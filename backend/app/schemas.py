from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


Role = Literal["admin", "teacher", "student"]
AttendanceStatus = Literal["present", "absent", "late"]


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=80)
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=160)
    password: str = Field(min_length=10, max_length=128)
    role: Role


class UserUpdate(BaseModel):
    email: EmailStr | None = None
    full_name: str | None = Field(default=None, min_length=1, max_length=160)
    role: Role | None = None
    is_active: bool | None = None


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    email: EmailStr
    full_name: str
    role: Role
    is_active: bool


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserRead


class ClassCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    department: str = Field(min_length=1, max_length=120)
    section: str = Field(min_length=1, max_length=40)
    teacher_id: int | None = None


class ClassRead(BaseModel):
    id: int
    name: str
    department: str
    section: str
    teacher_id: int | None
    teacher_name: str | None
    student_count: int


class StudentCreate(BaseModel):
    student_number: str = Field(min_length=1, max_length=40)
    full_name: str = Field(min_length=1, max_length=160)
    email: EmailStr
    class_id: int | None = None
    user_id: int | None = None


class StudentUpdate(BaseModel):
    student_number: str | None = Field(default=None, min_length=1, max_length=40)
    full_name: str | None = Field(default=None, min_length=1, max_length=160)
    email: EmailStr | None = None
    class_id: int | None = None
    user_id: int | None = None


class StudentRead(BaseModel):
    id: int
    student_number: str
    full_name: str
    email: EmailStr
    class_id: int | None
    class_name: str | None
    user_id: int | None


class AttendanceEntry(BaseModel):
    student_id: int
    status: AttendanceStatus


class AttendanceBatch(BaseModel):
    attendance_date: date
    entries: list[AttendanceEntry] = Field(min_length=1)


class AttendanceRead(BaseModel):
    id: int
    student_id: int
    student_number: str
    student_name: str
    class_id: int | None
    class_name: str | None
    attendance_date: date
    status: AttendanceStatus


class DashboardRead(BaseModel):
    role: Role
    students: int
    classes: int
    present_today: int
    absent_today: int
    late_today: int
    attendance_rate: float
