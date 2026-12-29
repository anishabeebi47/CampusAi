import json
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.database.db import get_db
from backend.database.models import ChatMessage, Conversation, Document, DocumentChunk, User
from backend.permissions import can_access_document, student_access
from backend.schemas import (
    ChatAskRequest,
    ChatAskResponse,
    ChatMessageResponse,
    CitationItem,
    ConversationSummary,
)
from backend.services.rag_engine import (
    SIMILARITY_THRESHOLD,
    cosine_similarity,
    generate_embedding,
    generate_rag_answer,
)


router = APIRouter(
    prefix="/api/chat",
    tags=["RAG Chatbot"]
)


@router.post("/ask", response_model=ChatAskResponse)
def ask_campus_ai(
    payload: ChatAskRequest,
    current_user: User = Depends(student_access),
    db: Session = Depends(get_db)
):
    question = payload.question.strip()
    if len(question) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Question must contain at least 2 characters"
        )

    # Resolve or create conversation
    if payload.conversation_id is not None:
        conversation = db.query(Conversation).filter(
            Conversation.id == payload.conversation_id,
            Conversation.user_id == current_user.id
        ).first()
        if conversation is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found"
            )
    else:
        title = question[:77] + "..." if len(question) > 80 else question
        conversation = Conversation(user_id=current_user.id, title=title)
        db.add(conversation)
        db.flush()

    # 1. RBAC + Department filtering BEFORE vector retrieval
    active_docs = db.query(Document).filter(Document.is_active.is_(True)).all()
    authorized_docs = {}
    for doc in active_docs:
        roles = [r.strip() for r in doc.allowed_roles.split(",") if r.strip()]
        if can_access_document(current_user, roles, doc.department):
            authorized_docs[doc.id] = doc

    retrieved_items = []
    if authorized_docs:
        query_vec, query_provider = generate_embedding(question)
        chunks = db.query(DocumentChunk).filter(
            DocumentChunk.document_id.in_(list(authorized_docs.keys()))
        ).all()

        scored = []
        for chunk in chunks:
            if chunk.embedding_provider != query_provider:
                chunk_vec, _ = generate_embedding(chunk.content)
            else:
                try:
                    chunk_vec = json.loads(chunk.embedding_json)
                except ValueError:
                    continue

            score = cosine_similarity(query_vec, chunk_vec)
            if score >= SIMILARITY_THRESHOLD:
                doc = authorized_docs[chunk.document_id]
                scored.append({
                    "document_id": doc.id,
                    "title": doc.title,
                    "department": doc.department,
                    "category": doc.category,
                    "chunk_index": chunk.chunk_index,
                    "score": round(score, 4),
                    "content": chunk.content,
                    "excerpt": chunk.content[:220] + ("..." if len(chunk.content) > 220 else ""),
                })

        scored.sort(key=lambda item: item["score"], reverse=True)
        retrieved_items = scored[: payload.top_k]

    # 2. Generate grounded answer + citations
    answer, model_used = generate_rag_answer(question, retrieved_items)
    citations = [
        CitationItem(
            document_id=item["document_id"],
            title=item["title"],
            department=item["department"],
            category=item["category"],
            chunk_index=item["chunk_index"],
            score=item["score"],
            excerpt=item["excerpt"],
        )
        for item in retrieved_items
    ]

    # 3. Persist conversation messages
    try:
        db.add(
            ChatMessage(
                conversation_id=conversation.id,
                role="user",
                content=question,
                citations_json="[]",
                model_used="user",
            )
        )
        db.add(
            ChatMessage(
                conversation_id=conversation.id,
                role="assistant",
                content=answer,
                citations_json=json.dumps([c.model_dump() for c in citations]),
                model_used=model_used,
            )
        )
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to save conversation"
        )

    return ChatAskResponse(
        conversation_id=conversation.id,
        question=question,
        answer=answer,
        citations=citations,
        model_used=model_used,
    )


@router.get("/conversations", response_model=List[ConversationSummary])
def list_conversations(
    current_user: User = Depends(student_access),
    db: Session = Depends(get_db)
):
    return (
        db.query(Conversation)
        .filter(Conversation.user_id == current_user.id)
        .order_by(Conversation.updated_at.desc(), Conversation.id.desc())
        .all()
    )


@router.get(
    "/conversations/{conversation_id}/messages",
    response_model=List[ChatMessageResponse]
)
def get_conversation_messages(
    conversation_id: int,
    current_user: User = Depends(student_access),
    db: Session = Depends(get_db)
):
    conversation = db.query(Conversation).filter(
        Conversation.id == conversation_id,
        Conversation.user_id == current_user.id
    ).first()
    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found"
        )

    result: list[ChatMessageResponse] = []
    for msg in conversation.messages:
        try:
            raw_citations = json.loads(msg.citations_json or "[]")
        except ValueError:
            raw_citations = []
        result.append(
            ChatMessageResponse(
                id=msg.id,
                role=msg.role,
                content=msg.content,
                citations=[CitationItem(**c) for c in raw_citations],
                model_used=msg.model_used,
                created_at=msg.created_at,
            )
        )
    return result


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_200_OK)
def delete_conversation(
    conversation_id: int,
    current_user: User = Depends(student_access),
    db: Session = Depends(get_db)
):
    conversation = db.query(Conversation).filter(
        Conversation.id == conversation_id,
        Conversation.user_id == current_user.id
    ).first()
    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found"
        )

    try:
        db.delete(conversation)
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to delete conversation"
        )
    return {"message": "Conversation deleted successfully", "id": conversation_id}
