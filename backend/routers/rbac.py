
from fastapi import APIRouter, Depends

from backend.database.models import User
from backend.permissions import (
    student_access,
    faculty_access,
    admin_access,
    require_department_access,
)

router = APIRouter(
    prefix="/api/rbac",
    tags=["Role-Based Access Control"]
)


# Student-level resources
@router.get("/student")
def student_resource(
    current_user: User = Depends(student_access)
):
    return {
        "message": "Student resources accessed successfully",
        "user": current_user.full_name,
        "role": current_user.role
    }


# Faculty-level resources
@router.get("/faculty")
def faculty_resource(
    current_user: User = Depends(faculty_access)
):
    return {
        "message": "Faculty resources accessed successfully",
        "user": current_user.full_name,
        "role": current_user.role
    }


# Admin-level resources
@router.get("/admin")
def admin_resource(
    current_user: User = Depends(admin_access)
):
    return {
        "message": "Admin resources accessed successfully",
        "user": current_user.full_name,
        "role": current_user.role
    }


# Department-restricted resources
@router.get("/department/{department}")
def department_resource(
    department: str,
    current_user: User = Depends(require_department_access)
):
    return {
        "message": f"Department '{department}' resources accessed successfully",
        "user": current_user.full_name,
        "role": current_user.role,
        "department": current_user.department
    }
