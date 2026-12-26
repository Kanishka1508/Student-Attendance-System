import csv
import io
from contextlib import asynccontextmanager
from datetime import date
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Query, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from openpyxl import Workbook
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.config import settings
from app.database import Base, engine, get_db
from app.models import Attendance, ClassGroup, Student, User
from app.schemas import (
    AttendanceBatch,
    AttendanceRead,
    ClassCreate,
    ClassRead,
    DashboardRead,
    StudentCreate,
    StudentRead,
    StudentUpdate,
    Token,
    UserCreate,
    UserRead,
    UserUpdate,
)
from app.security import create_access_token, decode_access_token, hash_password, verify_password


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(title="Student Attendance Tracker API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token")
DbSession = Annotated[Session, Depends(get_db)]


def current_user(token: Annotated[str, Depends(oauth2_scheme)], db: DbSession) -> User:
    subject = decode_access_token(token)
    if subject is None:
        raise HTTPException(status_code=401, detail="Invalid or expired access token")
    user = db.get(User, int(subject))
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="User account is inactive or unavailable")
    return user


CurrentUser = Annotated[User, Depends(current_user)]


def require_roles(user: User, *roles: str) -> None:
    if user.role not in roles:
        raise HTTPException(status_code=403, detail="You do not have permission to do this")


def class_for_user(db: Session, class_id: int, user: User) -> ClassGroup:
    group = db.get(ClassGroup, class_id)
    if group is None:
        raise HTTPException(status_code=404, detail="Class not found")
    if user.role == "teacher" and group.teacher_id != user.id:
        raise HTTPException(status_code=403, detail="This class is not assigned to you")
    return group


def student_read(student: Student) -> StudentRead:
    return StudentRead(
        id=student.id,
        student_number=student.student_number,
        full_name=student.full_name,
        email=student.email,
        class_id=student.class_id,
        class_name=student.class_group.name if student.class_group else None,
        user_id=student.user_id,
    )


def attendance_rows(
    db: Session,
    user: User,
    start_date: date,
    end_date: date,
    class_id: int | None = None,
) -> list[Attendance]:
    if start_date > end_date:
        raise HTTPException(status_code=422, detail="Start date must not be after end date")
    query = (
        select(Attendance)
        .join(Attendance.student)
        .options(joinedload(Attendance.student).joinedload(Student.class_group))
        .where(Attendance.attendance_date.between(start_date, end_date))
        .order_by(Attendance.attendance_date.desc(), Student.full_name)
    )
    if user.role == "teacher":
        query = query.join(Student.class_group).where(ClassGroup.teacher_id == user.id)
    elif user.role == "student":
        student = db.scalar(select(Student).where(Student.user_id == user.id))
        if student is None:
            return []
        query = query.where(Attendance.student_id == student.id)
    if class_id is not None:
        if user.role == "teacher":
            class_for_user(db, class_id, user)
        elif user.role == "student":
            raise HTTPException(status_code=403, detail="Students cannot filter by class")
        query = query.where(Student.class_id == class_id)
    return list(db.scalars(query).unique())


def to_attendance_read(record: Attendance) -> AttendanceRead:
    student = record.student
    return AttendanceRead(
        id=record.id,
        student_id=student.id,
        student_number=student.student_number,
        student_name=student.full_name,
        class_id=student.class_id,
        class_name=student.class_group.name if student.class_group else None,
        attendance_date=record.attendance_date,
        status=record.status,
    )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/auth/token", response_model=Token)
def login(
    form: Annotated[OAuth2PasswordRequestForm, Depends()], db: DbSession
) -> Token:
    user = db.scalar(select(User).where(User.username == form.username))
    if user is None or not verify_password(form.password, user.password_hash) or not user.is_active:
        raise HTTPException(status_code=401, detail="Incorrect username or password")
    return Token(access_token=create_access_token(str(user.id)), user=UserRead.model_validate(user))


@app.get("/auth/me", response_model=UserRead)
def me(user: CurrentUser) -> User:
    return user


@app.get("/dashboard", response_model=DashboardRead)
def dashboard(user: CurrentUser, db: DbSession) -> DashboardRead:
    today = date.today()
    query = select(Attendance).join(Attendance.student)
    if user.role == "teacher":
        query = query.join(Student.class_group).where(ClassGroup.teacher_id == user.id)
    elif user.role == "student":
        student = db.scalar(select(Student).where(Student.user_id == user.id))
        query = query.where(Attendance.student_id == (student.id if student else -1))
    today_records = list(db.scalars(query.where(Attendance.attendance_date == today)))
    if user.role == "admin":
        students = db.scalar(select(func.count()).select_from(Student)) or 0
        classes = db.scalar(select(func.count()).select_from(ClassGroup)) or 0
    elif user.role == "teacher":
        students = db.scalar(
            select(func.count()).select_from(Student).join(ClassGroup).where(ClassGroup.teacher_id == user.id)
        ) or 0
        classes = db.scalar(
            select(func.count()).select_from(ClassGroup).where(ClassGroup.teacher_id == user.id)
        ) or 0
    else:
        students, classes = 1, 1 if db.scalar(select(Student.id).where(Student.user_id == user.id)) else 0
    present = sum(item.status == "present" for item in today_records)
    absent = sum(item.status == "absent" for item in today_records)
    late = sum(item.status == "late" for item in today_records)
    marked = present + absent + late
    return DashboardRead(
        role=user.role,
        students=students,
        classes=classes,
        present_today=present,
        absent_today=absent,
        late_today=late,
        attendance_rate=round((present + late) * 100 / marked, 1) if marked else 0,
    )


@app.get("/users", response_model=list[UserRead])
def list_users(user: CurrentUser, db: DbSession) -> list[User]:
    require_roles(user, "admin")
    return list(db.scalars(select(User).order_by(User.full_name)))


@app.post("/users", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def create_user(payload: UserCreate, user: CurrentUser, db: DbSession) -> User:
    require_roles(user, "admin")
    new_user = User(
        username=payload.username,
        email=payload.email.lower(),
        full_name=payload.full_name,
        password_hash=hash_password(payload.password),
        role=payload.role,
    )
    db.add(new_user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Username or email is already in use") from exc
    db.refresh(new_user)
    return new_user


@app.patch("/users/{user_id}", response_model=UserRead)
def update_user(user_id: int, payload: UserUpdate, user: CurrentUser, db: DbSession) -> User:
    require_roles(user, "admin")
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(target, key, value.lower() if key == "email" and value else value)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Email is already in use") from exc
    db.refresh(target)
    return target


@app.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(user_id: int, user: CurrentUser, db: DbSession) -> Response:
    require_roles(user, "admin")
    if user_id == user.id:
        raise HTTPException(status_code=400, detail="You cannot delete your own account")
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    db.delete(target)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.get("/classes", response_model=list[ClassRead])
def list_classes(user: CurrentUser, db: DbSession) -> list[ClassRead]:
    query = select(ClassGroup).options(joinedload(ClassGroup.teacher), joinedload(ClassGroup.students))
    if user.role == "teacher":
        query = query.where(ClassGroup.teacher_id == user.id)
    elif user.role == "student":
        student = db.scalar(select(Student).where(Student.user_id == user.id))
        query = query.where(ClassGroup.id == (student.class_id if student else -1))
    groups = db.scalars(query.order_by(ClassGroup.name)).unique()
    return [
        ClassRead(
            id=group.id,
            name=group.name,
            department=group.department,
            section=group.section,
            teacher_id=group.teacher_id,
            teacher_name=group.teacher.full_name if group.teacher else None,
            student_count=len(group.students),
        )
        for group in groups
    ]


@app.post("/classes", response_model=ClassRead, status_code=status.HTTP_201_CREATED)
def create_class(payload: ClassCreate, user: CurrentUser, db: DbSession) -> ClassRead:
    require_roles(user, "admin")
    if payload.teacher_id is not None:
        teacher = db.get(User, payload.teacher_id)
        if teacher is None or teacher.role != "teacher":
            raise HTTPException(status_code=422, detail="Assigned account must be a teacher")
    group = ClassGroup(**payload.model_dump())
    db.add(group)
    db.commit()
    db.refresh(group)
    return ClassRead(
        id=group.id, name=group.name, department=group.department, section=group.section,
        teacher_id=group.teacher_id, teacher_name=group.teacher.full_name if group.teacher else None,
        student_count=0,
    )


@app.patch("/classes/{class_id}", response_model=ClassRead)
def update_class(
    class_id: int, payload: ClassCreate, user: CurrentUser, db: DbSession
) -> ClassRead:
    require_roles(user, "admin")
    group = db.get(ClassGroup, class_id)
    if group is None:
        raise HTTPException(status_code=404, detail="Class not found")
    if payload.teacher_id is not None:
        teacher = db.get(User, payload.teacher_id)
        if teacher is None or teacher.role != "teacher":
            raise HTTPException(status_code=422, detail="Assigned account must be a teacher")
    for key, value in payload.model_dump().items():
        setattr(group, key, value)
    db.commit()
    db.refresh(group)
    return ClassRead(
        id=group.id, name=group.name, department=group.department, section=group.section,
        teacher_id=group.teacher_id, teacher_name=group.teacher.full_name if group.teacher else None,
        student_count=len(group.students),
    )


@app.delete("/classes/{class_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_class(class_id: int, user: CurrentUser, db: DbSession) -> Response:
    require_roles(user, "admin")
    group = db.get(ClassGroup, class_id)
    if group is None:
        raise HTTPException(status_code=404, detail="Class not found")
    db.delete(group)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.get("/students", response_model=list[StudentRead])
def list_students(
    user: CurrentUser,
    db: DbSession,
    search: str = Query(default="", max_length=120),
    class_id: int | None = None,
) -> list[StudentRead]:
    require_roles(user, "admin", "teacher")
    query = select(Student).options(joinedload(Student.class_group))
    if user.role == "teacher":
        query = query.join(Student.class_group).where(ClassGroup.teacher_id == user.id)
    if class_id is not None:
        if user.role == "teacher":
            class_for_user(db, class_id, user)
        query = query.where(Student.class_id == class_id)
    if search:
        term = f"%{search.strip()}%"
        query = query.where(
            (Student.full_name.ilike(term))
            | (Student.student_number.ilike(term))
            | (Student.email.ilike(term))
        )
    return [student_read(student) for student in db.scalars(query.order_by(Student.full_name)).unique()]


@app.post("/students", response_model=StudentRead, status_code=status.HTTP_201_CREATED)
def create_student(payload: StudentCreate, user: CurrentUser, db: DbSession) -> StudentRead:
    require_roles(user, "admin")
    if payload.class_id is not None and db.get(ClassGroup, payload.class_id) is None:
        raise HTTPException(status_code=422, detail="Class not found")
    if payload.user_id is not None:
        linked_user = db.get(User, payload.user_id)
        if linked_user is None or linked_user.role != "student":
            raise HTTPException(status_code=422, detail="Linked account must have student role")
    student_values = payload.model_dump()
    student_values["email"] = str(payload.email).lower()
    student = Student(**student_values)
    db.add(student)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409, detail="Student number, email, or account link is already in use"
        ) from exc
    db.refresh(student)
    return student_read(student)


@app.patch("/students/{student_id}", response_model=StudentRead)
def update_student(
    student_id: int, payload: StudentUpdate, user: CurrentUser, db: DbSession
) -> StudentRead:
    require_roles(user, "admin")
    student = db.get(Student, student_id)
    if student is None:
        raise HTTPException(status_code=404, detail="Student not found")
    updates = payload.model_dump(exclude_unset=True)
    if updates.get("class_id") is not None and db.get(ClassGroup, updates["class_id"]) is None:
        raise HTTPException(status_code=422, detail="Class not found")
    if updates.get("user_id") is not None:
        linked_user = db.get(User, updates["user_id"])
        if linked_user is None or linked_user.role != "student":
            raise HTTPException(status_code=422, detail="Linked account must have student role")
    for key, value in updates.items():
        setattr(student, key, str(value).lower() if key == "email" else value)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Student details or account link already in use") from exc
    db.refresh(student)
    return student_read(student)


@app.delete("/students/{student_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_student(student_id: int, user: CurrentUser, db: DbSession) -> Response:
    require_roles(user, "admin")
    student = db.get(Student, student_id)
    if student is None:
        raise HTTPException(status_code=404, detail="Student not found")
    db.delete(student)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.get("/attendance/classes/{class_id}", response_model=list[AttendanceRead])
def get_class_attendance(
    class_id: int,
    user: CurrentUser,
    db: DbSession,
    attendance_date: date = Query(default_factory=date.today),
) -> list[AttendanceRead]:
    require_roles(user, "admin", "teacher")
    class_for_user(db, class_id, user)
    records = db.scalars(
        select(Attendance)
        .join(Attendance.student)
        .options(joinedload(Attendance.student).joinedload(Student.class_group))
        .where(Student.class_id == class_id, Attendance.attendance_date == attendance_date)
        .order_by(Student.full_name)
    ).unique()
    return [to_attendance_read(record) for record in records]


@app.put("/attendance/classes/{class_id}", response_model=list[AttendanceRead])
def save_class_attendance(
    class_id: int, payload: AttendanceBatch, user: CurrentUser, db: DbSession
) -> list[AttendanceRead]:
    require_roles(user, "admin", "teacher")
    class_for_user(db, class_id, user)
    student_ids = [entry.student_id for entry in payload.entries]
    if len(student_ids) != len(set(student_ids)):
        raise HTTPException(status_code=422, detail="Each student can only be included once")
    enrolled = set(
        db.scalars(select(Student.id).where(Student.class_id == class_id, Student.id.in_(student_ids)))
    )
    if enrolled != set(student_ids):
        raise HTTPException(status_code=422, detail="All students must belong to the selected class")
    existing = {
        record.student_id: record
        for record in db.scalars(
            select(Attendance).where(
                Attendance.student_id.in_(student_ids),
                Attendance.attendance_date == payload.attendance_date,
            )
        )
    }
    for entry in payload.entries:
        record = existing.get(entry.student_id)
        if record is None:
            db.add(
                Attendance(
                    student_id=entry.student_id,
                    attendance_date=payload.attendance_date,
                    status=entry.status,
                    marked_by=user.id,
                )
            )
        else:
            record.status = entry.status
            record.marked_by = user.id
    db.commit()
    saved = db.scalars(
        select(Attendance)
        .join(Attendance.student)
        .options(joinedload(Attendance.student).joinedload(Student.class_group))
        .where(Student.class_id == class_id, Attendance.attendance_date == payload.attendance_date)
        .order_by(Student.full_name)
    ).unique()
    return [to_attendance_read(record) for record in saved]


@app.get("/attendance/me", response_model=list[AttendanceRead])
def my_attendance(
    user: CurrentUser,
    db: DbSession,
    start_date: date = Query(default_factory=lambda: date.today().replace(day=1)),
    end_date: date = Query(default_factory=date.today),
) -> list[AttendanceRead]:
    require_roles(user, "student")
    return [to_attendance_read(row) for row in attendance_rows(db, user, start_date, end_date)]


@app.get("/reports/attendance", response_model=list[AttendanceRead])
def attendance_report(
    user: CurrentUser,
    db: DbSession,
    start_date: date = Query(default_factory=lambda: date.today().replace(day=1)),
    end_date: date = Query(default_factory=date.today),
    class_id: int | None = None,
) -> list[AttendanceRead]:
    return [
        to_attendance_read(row)
        for row in attendance_rows(db, user, start_date, end_date, class_id)
    ]


@app.get("/reports/attendance/export")
def export_attendance(
    user: CurrentUser,
    db: DbSession,
    start_date: date = Query(default_factory=lambda: date.today().replace(day=1)),
    end_date: date = Query(default_factory=date.today),
    format: str = Query(default="csv", pattern="^(csv|xlsx)$"),
    class_id: int | None = None,
) -> Response:
    rows = [
        to_attendance_read(row).model_dump()
        for row in attendance_rows(db, user, start_date, end_date, class_id)
    ]
    headers = ["student_number", "student_name", "class_name", "attendance_date", "status"]
    if format == "csv":
        output = io.StringIO()
        writer = csv.DictWriter(output, fieldnames=headers)
        writer.writeheader()
        writer.writerows({key: str(row[key] or "") for key in headers} for row in rows)
        return Response(
            content=output.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="attendance-report.csv"'},
        )
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Attendance"
    sheet.append(headers)
    for row in rows:
        sheet.append([str(row[key] or "") for key in headers])
    output_bytes = io.BytesIO()
    workbook.save(output_bytes)
    return Response(
        content=output_bytes.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="attendance-report.xlsx"'},
    )
