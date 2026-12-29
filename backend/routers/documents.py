import json
import os
import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from backend.database.db import get_db
from backend.database.models import Document, DocumentChunk, User
from backend.permissions import (
    VALID_ROLES,
    can_access_department,
    can_access_document,
    faculty_access,
    student_access,
)
from backend.schemas import DocumentResponse, DocumentUpdate
from backend.services.pdf_extractor import extract_text_from_file
from backend.services.rag_engine import chunk_text, generate_embedding


UPLOAD_DIR = Path("backend/uploads")
ALLOWED_EXTENSIONS = {".pdf", ".txt", ".md"}
MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024  # 15 MB

router = APIRouter(
    prefix="/api/documents",
    tags=["Document Management"]
)


def _parse_and_validate_roles(roles_input: str | list[str]) -> list[str]:
    if isinstance(roles_input, str):
        roles = [r.strip().lower() for r in roles_input.split(",") if r.strip()]
    else:
        roles = [r.strip().lower() for r in roles_input if r.strip()]

    if not roles:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one allowed role must be specified"
        )

    invalid = set(roles) - VALID_ROLES
    if invalid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid roles: {', '.join(sorted(invalid))}"
        )

    # Deduplicate preserving order
    return list(dict.fromkeys(roles))


def _ensure_can_modify_document(user: User, doc: Document) -> None:
    if user.role == "admin":
        return
    if doc.uploaded_by != user.id and not can_access_department(user, doc.department, allow_general=False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to modify this document"
        )


@router.post(
    "/upload",
    response_model=DocumentResponse,
    status_code=status.HTTP_201_CREATED
)
async def upload_document(
    file: UploadFile = File(...),
    title: str = Form(...),
    category: str = Form("Academics"),
    department: str = Form("General"),
    allowed_roles: str = Form("student,faculty,admin"),
    current_user: User = Depends(faculty_access),
    db: Session = Depends(get_db)
):
    clean_title = title.strip()
    clean_category = category.strip() or "Academics"
    clean_department = department.strip() or "General"

    if len(clean_title) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Document title must be at least 2 characters"
        )

    roles_list = _parse_and_validate_roles(allowed_roles)

    # Faculty can only upload to General or their own department
    if not can_access_department(current_user, clean_department, allow_general=True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Faculty can only upload documents for General or their own department"
        )

    original_name = os.path.basename(file.filename or "document.pdf")
    ext = os.path.splitext(original_name)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Allowed formats: PDF, TXT, MD"
        )

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty"
        )
    if len(file_bytes) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File size exceeds 15 MB limit"
        )

    try:
        extracted_text = extract_text_from_file(file_bytes, original_name)
    except ValueError as err:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(err))

    if not extracted_text.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No readable text could be extracted from the document"
        )

    chunks = chunk_text(extracted_text)
    if not chunks:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Document text produced no valid chunks"
        )

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid.uuid4().hex}_{original_name}"
    stored_path = UPLOAD_DIR / stored_name
    stored_path.write_bytes(file_bytes)

    doc = Document(
        title=clean_title,
        filename=original_name,
        file_path=str(stored_path),
        content_type=file.content_type or "application/pdf",
        category=clean_category,
        department=clean_department,
        allowed_roles=",".join(roles_list),
        chunk_count=len(chunks),
        uploaded_by=current_user.id,
        is_active=True
    )

    try:
        db.add(doc)
        db.flush()

        for idx, chunk_content in enumerate(chunks):
            embedding, provider = generate_embedding(chunk_content)
            db.add(
                DocumentChunk(
                    document_id=doc.id,
                    chunk_index=idx,
                    content=chunk_content,
                    embedding_json=json.dumps(embedding),
                    embedding_provider=provider
                )
            )

        db.commit()
        db.refresh(doc)
    except Exception:
        db.rollback()
        if stored_path.exists():
            stored_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to store document and embeddings"
        )

    return doc


@router.get("", response_model=List[DocumentResponse])
def list_documents(
    category: Optional[str] = Query(default=None),
    department: Optional[str] = Query(default=None),
    current_user: User = Depends(student_access),
    db: Session = Depends(get_db)
):
    query = db.query(Document)

    if current_user.role != "admin":
        query = query.filter(Document.is_active.is_(True))

    if category and category.strip():
        query = query.filter(Document.category.ilike(category.strip()))

    if department and department.strip():
        query = query.filter(Document.department.ilike(department.strip()))

    docs = query.order_by(Document.created_at.desc(), Document.id.desc()).all()

    authorized_docs = []
    for doc in docs:
        roles = [r.strip() for r in doc.allowed_roles.split(",") if r.strip()]
        if can_access_document(current_user, roles, doc.department):
            authorized_docs.append(doc)

    return authorized_docs


@router.get("/{doc_id}", response_model=DocumentResponse)
def get_document(
    doc_id: int,
    current_user: User = Depends(student_access),
    db: Session = Depends(get_db)
):
    doc = db.query(Document).filter(Document.id == doc_id).first()
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    if not doc.is_active and current_user.role != "admin":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    roles = [r.strip() for r in doc.allowed_roles.split(",") if r.strip()]
    if not can_access_document(current_user, roles, doc.department):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this document"
        )

    return doc


@router.patch("/{doc_id}", response_model=DocumentResponse)
def update_document(
    doc_id: int,
    update_data: DocumentUpdate,
    current_user: User = Depends(faculty_access),
    db: Session = Depends(get_db)
):
    doc = db.query(Document).filter(Document.id == doc_id).first()
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    _ensure_can_modify_document(current_user, doc)

    if update_data.title is not None:
        doc.title = update_data.title.strip()
    if update_data.category is not None:
        doc.category = update_data.category.strip()
    if update_data.department is not None:
        new_dept = update_data.department.strip()
        if not can_access_department(current_user, new_dept, allow_general=True):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You cannot move a document to another department"
            )
        doc.department = new_dept
    if update_data.allowed_roles is not None:
        roles_list = _parse_and_validate_roles(update_data.allowed_roles)
        doc.allowed_roles = ",".join(roles_list)
    if update_data.is_active is not None:
        doc.is_active = update_data.is_active

    try:
        db.commit()
        db.refresh(doc)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to update document"
        )

    return doc


@router.delete("/{doc_id}", status_code=status.HTTP_200_OK)
def delete_document(
    doc_id: int,
    current_user: User = Depends(faculty_access),
    db: Session = Depends(get_db)
):
    doc = db.query(Document).filter(Document.id == doc_id).first()
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    _ensure_can_modify_document(current_user, doc)

    file_path = Path(doc.file_path)
    try:
        db.delete(doc)
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to delete document"
        )

    if file_path.exists():
        file_path.unlink(missing_ok=True)

    return {"message": "Document deleted successfully", "id": doc_id}
