import os
from datetime import date

os.environ["JWT_SECRET_KEY"] = "test-only-secret-key-for-attendance"
os.environ["DATABASE_URL"] = "sqlite://"

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import main
from app.database import get_db
from app.models import Attendance, ClassGroup, Student, User
from app.security import hash_password


def make_client():
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSession = sessionmaker(bind=test_engine, autoflush=False, expire_on_commit=False)
    main.engine = test_engine

    def override_get_db():
        with TestingSession() as db:
            yield db

    main.app.dependency_overrides[get_db] = override_get_db
    client = TestClient(main.app)
    client.__enter__()

    with TestingSession() as db:
        admin = User(
            username="admin", email="admin@example.com", full_name="Admin User",
            password_hash=hash_password("secure-password-123"), role="admin",
        )
        teacher = User(
            username="teacher", email="teacher@example.com", full_name="Taylor Teacher",
            password_hash=hash_password("secure-password-123"), role="teacher",
        )
        learner = User(
            username="learner", email="learner@example.com", full_name="Lee Learner",
            password_hash=hash_password("secure-password-123"), role="student",
        )
        other_learner = User(
            username="learner-two", email="learner2@example.com", full_name="Morgan Learner",
            password_hash=hash_password("secure-password-123"), role="student",
        )
        db.add_all([admin, teacher, learner, other_learner])
        db.flush()
        group = ClassGroup(
            name="Science", department="STEM", section="A", teacher_id=teacher.id
        )
        db.add(group)
        db.flush()
        db.add_all(
            [
                Student(
                    student_number="S-100", full_name="Lee Learner",
                    email="learner@example.com", class_id=group.id, user_id=learner.id,
                ),
                Student(
                    student_number="S-101", full_name="Morgan Learner",
                    email="learner2@example.com", class_id=group.id, user_id=other_learner.id,
                ),
            ]
        )
        db.commit()

    return client, TestingSession


def login(client: TestClient, username: str) -> dict[str, str]:
    response = client.post(
        "/auth/token",
        data={"username": username, "password": "secure-password-123"},
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_teacher_attendance_is_updated_without_duplicate_daily_rows():
    client, session_factory = make_client()
    try:
        headers = login(client, "teacher")
        with session_factory() as db:
            group_id = db.scalar(select(ClassGroup.id))
            student_ids = list(db.scalars(select(Student.id).order_by(Student.student_number)))
        endpoint = f"/attendance/classes/{group_id}"
        day = date.today().isoformat()
        first = client.put(
            endpoint,
            headers=headers,
            json={
                "attendance_date": day,
                "entries": [
                    {"student_id": student_ids[0], "status": "present"},
                    {"student_id": student_ids[1], "status": "late"},
                ],
            },
        )
        assert first.status_code == 200
        second = client.put(
            endpoint,
            headers=headers,
            json={
                "attendance_date": day,
                "entries": [
                    {"student_id": student_ids[0], "status": "absent"},
                    {"student_id": student_ids[1], "status": "present"},
                ],
            },
        )
        assert second.status_code == 200
        assert [row["status"] for row in second.json()] == ["absent", "present"]
        with session_factory() as db:
            count = db.scalar(select(func.count()).select_from(Attendance))
        assert count == 2
    finally:
        client.__exit__(None, None, None)
        main.app.dependency_overrides.clear()


def test_student_can_only_access_own_records_and_cannot_browse_directory():
    client, session_factory = make_client()
    try:
        teacher_headers = login(client, "teacher")
        with session_factory() as db:
            group_id = db.scalar(select(ClassGroup.id))
            student_ids = list(db.scalars(select(Student.id).order_by(Student.student_number)))
        response = client.put(
            f"/attendance/classes/{group_id}",
            headers=teacher_headers,
            json={
                "attendance_date": date.today().isoformat(),
                "entries": [
                    {"student_id": student_ids[0], "status": "present"},
                    {"student_id": student_ids[1], "status": "absent"},
                ],
            },
        )
        assert response.status_code == 200

        student_headers = login(client, "learner")
        assert client.get("/students", headers=student_headers).status_code == 403
        personal = client.get(
            f"/attendance/me?start_date={date.today().isoformat()}&end_date={date.today().isoformat()}",
            headers=student_headers,
        )
        assert personal.status_code == 200
        assert [row["student_id"] for row in personal.json()] == [student_ids[0]]
    finally:
        client.__exit__(None, None, None)
        main.app.dependency_overrides.clear()
