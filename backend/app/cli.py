import getpass

from sqlalchemy import select

from app.database import Base, SessionLocal, engine
from app.models import User
from app.security import hash_password


def create_admin() -> None:
    Base.metadata.create_all(bind=engine)
    username = input("Admin username: ").strip()
    full_name = input("Admin full name: ").strip()
    email = input("Admin email: ").strip().lower()
    password = getpass.getpass("Password (at least 10 characters): ")
    if len(password) < 10:
        raise SystemExit("Password must contain at least 10 characters.")

    with SessionLocal() as db:
        exists = db.scalar(
            select(User).where((User.username == username) | (User.email == email))
        )
        if exists:
            raise SystemExit("A user with that username or email already exists.")
        db.add(
            User(
                username=username,
                full_name=full_name,
                email=email,
                password_hash=hash_password(password),
                role="admin",
            )
        )
        db.commit()
    print("Admin account created.")


if __name__ == "__main__":
    create_admin()
