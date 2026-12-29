
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from backend.database.db import get_db
from backend.database.models import User

from backend.schemas import (
    UserCreate,
    UserResponse,
    TokenResponse
)

from backend.security import (
    hash_password,
    verify_password,
    create_access_token,
    get_current_user
)


router = APIRouter(
    prefix="/api/auth",
    tags=["Authentication"]
)


# --------------------------------
# 1. STUDENT REGISTRATION
# --------------------------------

@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED
)
def register_user(
    user_data: UserCreate,
    db: Session = Depends(get_db)
):

    email = str(user_data.email).strip().lower()

    # Check duplicate email
    existing_user = db.query(User).filter(
        User.email == email
    ).first()

    if existing_user:
        raise HTTPException(
            status_code=409,
            detail="Email already registered"
        )

    # Hash password
    hashed_password = hash_password(
        user_data.password
    )

    # Create student account
    new_user = User(
        full_name=user_data.full_name.strip(),
        email=email,
        password_hash=hashed_password,
        role="student",
        department="General"
    )

    try:
        db.add(new_user)
        db.commit()
        db.refresh(new_user)

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to create account"
        )

    return new_user


# --------------------------------
# 2. USER LOGIN
# --------------------------------

@router.post(
    "/login",
    response_model=TokenResponse
)
def login_user(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db)
):

    email = form_data.username.strip().lower()

    # Find user
    user = db.query(User).filter(
        User.email == email
    ).first()

    # Verify credentials
    if (
        user is None
        or not verify_password(
            form_data.password,
            user.password_hash
        )
        or not user.is_active
    ):

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"}
        )

    # Generate JWT
    access_token = create_access_token(user.id)

    return {
        "access_token": access_token,
        "token_type": "bearer"
    }


# --------------------------------
# 3. GET LOGGED-IN USER PROFILE
# --------------------------------

@router.get(
    "/me",
    response_model=UserResponse
)
def get_profile(
    current_user: User = Depends(get_current_user)
):

    return current_user
