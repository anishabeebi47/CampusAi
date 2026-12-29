
from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, EmailStr, Field, ConfigDict, field_validator


# 1. Registration input
class UserCreate(BaseModel):

    full_name: str = Field(
        min_length=2,
        max_length=100
    )

    email: EmailStr

    password: str = Field(
        min_length=8,
        max_length=128
    )


# 2. User information returned to frontend
class UserResponse(BaseModel):

    id: int
    full_name: str
    email: EmailStr
    role: str
    department: str
    is_active: bool

    model_config = ConfigDict(from_attributes=True)


# 3. Login response
class TokenResponse(BaseModel):

    access_token: str
    token_type: str


# 4. Admin view of a user (includes created_at, never exposes password_hash)
class AdminUserResponse(BaseModel):

    id: int
    full_name: str
    email: EmailStr
    role: str
    department: str
    is_active: bool
    created_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


# 5. Admin creating a faculty account
class FacultyCreate(BaseModel):

    full_name: str = Field(
        min_length=2,
        max_length=100
    )

    email: EmailStr

    password: str = Field(
        min_length=8,
        max_length=128
    )

    department: str = Field(
        min_length=1,
        max_length=50
    )


# 6. Admin updating user role and/or department
class UserUpdate(BaseModel):

    role: Optional[str] = None
    department: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=50
    )


# 7. Admin activating or deactivating a user
class UserStatusUpdate(BaseModel):

    is_active: bool


# 8. Document metadata response
class DocumentResponse(BaseModel):

    id: int
    title: str
    filename: str
    content_type: str
    category: str
    department: str
    allowed_roles: List[str]
    chunk_count: int
    uploaded_by: int
    is_active: bool
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)

    @field_validator("allowed_roles", mode="before")
    @classmethod
    def parse_allowed_roles(cls, value):
        if isinstance(value, str):
            return [r.strip() for r in value.split(",") if r.strip()]
        return value


# 9. Document update input
class DocumentUpdate(BaseModel):

    title: Optional[str] = Field(default=None, min_length=2, max_length=200)
    category: Optional[str] = Field(default=None, min_length=2, max_length=50)
    department: Optional[str] = Field(default=None, min_length=1, max_length=50)
    allowed_roles: Optional[List[str]] = None
    is_active: Optional[bool] = None


# 10. RAG source citation
class CitationItem(BaseModel):

    document_id: int
    title: str
    department: str
    category: str
    chunk_index: int
    score: float
    excerpt: str


# 11. RAG chat request
class ChatAskRequest(BaseModel):

    question: str = Field(min_length=2, max_length=1000)
    conversation_id: Optional[int] = None
    top_k: int = Field(default=4, ge=1, le=10)


# 12. RAG chat response
class ChatAskResponse(BaseModel):

    conversation_id: int
    question: str
    answer: str
    citations: List[CitationItem]
    model_used: str


# 13. Conversation summary
class ConversationSummary(BaseModel):

    id: int
    title: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


# 14. Stored chat message
class ChatMessageResponse(BaseModel):

    id: int
    role: str
    content: str
    citations: List[CitationItem] = []
    model_used: str
    created_at: Optional[datetime] = None
