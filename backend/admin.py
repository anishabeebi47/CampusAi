
from getpass import getpass

from backend.database.db import SessionLocal
from backend.database.models import User
from backend.security import hash_password


def create_admin():
    db = SessionLocal()

    try:
        # Only allow this script to create the first Admin
        existing_admin = db.query(User).filter(
            User.role == "admin"
        ).first()

        if existing_admin:
            print("An Admin account already exists.")
            print("Use the existing Admin account.")
            return

        print("\n--- CampusAI First Admin Setup ---")

        full_name = input("Admin full name: ").strip()
        email = input("Admin email: ").strip().lower()
        department = input("Department: ").strip() or "General"

        if not full_name or not email:
            print("Name and email are required.")
            return

        existing_user = db.query(User).filter(
            User.email == email
        ).first()

        if existing_user:
            print("This email is already registered.")
            print("Choose another email for the first Admin.")
            return

        password = getpass("Create Admin password: ")
        confirm_password = getpass("Confirm Admin password: ")

        if len(password) < 8:
            print("Password must contain at least 8 characters.")
            return

        if password != confirm_password:
            print("Passwords do not match.")
            return

        admin_user = User(
            full_name=full_name,
            email=email,
            password_hash=hash_password(password),
            role="admin",
            department=department,
            is_active=True
        )

        db.add(admin_user)
        db.commit()

        print("\nAdmin account created successfully!")
        print(f"Admin email: {email}")

    except Exception as error:
        db.rollback()
        print("Unable to create Admin account.")
        print("Error:", error)

    finally:
        db.close()


if __name__ == "__main__":
    create_admin()
