
from fastapi import Depends, HTTPException, status

from backend.database.models import User
from backend.security import get_current_user


# Available CampusAI roles
VALID_ROLES = {
    "student",
    "faculty",
    "admin"
}


# Reusable role permission checker
def require_roles(*allowed_roles: str):

    # Validate configured roles
    invalid_roles = set(allowed_roles) - VALID_ROLES

    if invalid_roles:
        raise ValueError(
            f"Invalid roles configured: {invalid_roles}"
        )

    def role_checker(
        current_user: User = Depends(get_current_user)
    ) -> User:

        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to access this resource"
            )

        return current_user

    return role_checker


# Role-specific permission dependencies
student_access = require_roles("student", "faculty", "admin")

faculty_access = require_roles("faculty", "admin")

admin_access = require_roles("admin")


def can_access_department(user: User, target_department: str, allow_general: bool = True) -> bool:
    """Return True if the user can access resources belonging to target_department."""
    if user.role == "admin":
        return True

    target = (target_department or "").strip().lower()
    user_dept = (user.department or "").strip().lower()

    if allow_general and target in {"general", "all"}:
        return True

    return bool(target) and user_dept == target


def can_access_document(user: User, allowed_roles: list[str], department: str) -> bool:
    """Check both role-based and department-based access for a campus resource."""
    if user.role == "admin":
        return True

    normalized_roles = {r.strip().lower() for r in allowed_roles}
    if user.role not in normalized_roles:
        return False

    return can_access_department(user, department, allow_general=True)


def require_department_access(department: str, current_user: User = Depends(student_access)) -> User:
    """Dependency enforcing strict department-level access (Admins bypass)."""
    if not can_access_department(current_user, department, allow_general=False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this department's resources"
        )
    return current_user
