from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.database.db import get_db
from backend.database.models import User
from backend.permissions import VALID_ROLES, admin_access
from backend.schemas import (
    AdminUserResponse,
    FacultyCreate,
    UserStatusUpdate,
    UserUpdate,
)
from backend.security import hash_password


router = APIRouter(
    prefix="/api/admin",
    tags=["Admin Management"]
)


def _commit_user_changes(db: Session, user: User, error_detail: str) -> User:
    """Commit a user transaction and refresh the instance, rolling back on failure."""
    try:
        db.commit()
        db.refresh(user)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=error_detail
        )
    return user


# --------------------------------
# 1. ADMIN USER LIST
# --------------------------------

@router.get(
    "/users",
    response_model=List[AdminUserResponse]
)
def list_users(
    role: Optional[str] = Query(default=None),
    department: Optional[str] = Query(default=None),
    current_admin: User = Depends(admin_access),
    db: Session = Depends(get_db)
):
    query = db.query(User)

    if role is not None:
        normalized_role = role.strip().lower()
        if normalized_role not in VALID_ROLES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid role filter. Must be one of: {', '.join(sorted(VALID_ROLES))}"
            )
        query = query.filter(User.role == normalized_role)

    if department is not None:
        cleaned_department = department.strip()
        if cleaned_department:
            query = query.filter(User.department.ilike(cleaned_department))

    return query.order_by(User.id.asc()).all()


# --------------------------------
# 2. CREATE FACULTY ACCOUNT
# --------------------------------

@router.post(
    "/faculty",
    response_model=AdminUserResponse,
    status_code=status.HTTP_201_CREATED
)
def create_faculty_account(
    faculty_data: FacultyCreate,
    current_admin: User = Depends(admin_access),
    db: Session = Depends(get_db)
):
    email = str(faculty_data.email).strip().lower()
    full_name = faculty_data.full_name.strip()
    department = faculty_data.department.strip()

    if len(full_name) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Full name must contain at least 2 characters"
        )

    if not department:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Department is required"
        )

    existing_user = db.query(User).filter(User.email == email).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered"
        )

    new_faculty = User(
        full_name=full_name,
        email=email,
        password_hash=hash_password(faculty_data.password),
        role="faculty",
        department=department,
        is_active=True
    )

    db.add(new_faculty)
    return _commit_user_changes(db, new_faculty, "Unable to create faculty account")


# --------------------------------
# 3. UPDATE USER ROLE AND DEPARTMENT
# --------------------------------

@router.patch(
    "/users/{user_id}",
    response_model=AdminUserResponse
)
def update_user_role_or_department(
    user_id: int,
    update_data: UserUpdate,
    current_admin: User = Depends(admin_access),
    db: Session = Depends(get_db)
):
    if update_data.role is None and update_data.department is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one of role or department must be provided"
        )

    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )

    if update_data.role is not None:
        normalized_role = update_data.role.strip().lower()
        if normalized_role not in VALID_ROLES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid role. Must be one of: {', '.join(sorted(VALID_ROLES))}"
            )
        if user.id == current_admin.id and normalized_role != "admin":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot demote your own admin account"
            )
        user.role = normalized_role

    if update_data.department is not None:
        cleaned_department = update_data.department.strip()
        if not cleaned_department:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Department cannot be empty"
            )
        user.department = cleaned_department

    return _commit_user_changes(db, user, "Unable to update user")


# --------------------------------
# 4. ACTIVATE OR DEACTIVATE USER
# --------------------------------

@router.patch(
    "/users/{user_id}/status",
    response_model=AdminUserResponse
)
def update_user_status(
    user_id: int,
    status_data: UserStatusUpdate,
    current_admin: User = Depends(admin_access),
    db: Session = Depends(get_db)
):
    user = db.query(User).filter(User.id == user_id).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )

    if user.id == current_admin.id and not status_data.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own admin account"
        )

    user.is_active = status_data.is_active
    return _commit_user_changes(db, user, "Unable to update user status")
