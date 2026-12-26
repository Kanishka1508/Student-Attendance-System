<<<<<<< HEAD
# 🎓 Student Attendance System
=======
# Student Attendance Tracker
>>>>>>> e6f39ec (Docker updates)

**A Role-Based Student Attendance Management Platform**

Student Attendance System is a web-based application designed to simplify attendance management for educational institutions. It provides a centralized platform where administrators, teachers, and students can manage, record, monitor, and track attendance efficiently.

Built with **React, TypeScript, FastAPI, and PostgreSQL**, the application focuses on secure authentication, role-based access, and streamlined attendance workflows.

---

## ✨ Features

### 🔐 Authentication & Authorization
- Secure user login and authentication.
- JWT-based authentication.
- Password hashing using Argon2.
- Role-based access control.
- Protected application routes and APIs.

### 👨‍💼 Admin Dashboard
- Manage students and teachers.
- Create and manage classes.
- Manage user accounts and roles.
- Monitor attendance records.
- Generate attendance reports.
- Export attendance data to CSV and Excel.

### 👨‍🏫 Teacher Dashboard
- View assigned classes.
- Access student lists.
- Mark and manage student attendance.
- Track attendance records.
- View class attendance reports.

### 🎓 Student Dashboard
- View personal attendance records.
- Monitor attendance percentage.
- Track attendance history.
- Access individual attendance reports.

### 📊 Attendance Management
- Daily attendance tracking.
- Centralized attendance records.
- Class-wise attendance monitoring.
- Attendance reporting and export.
- PostgreSQL database integration.

---

## 🛠️ Tech Stack

| Category | Technologies |
|---|---|
| Frontend | React, TypeScript |
| Styling | Tailwind CSS |
| Backend | Python, FastAPI |
| Database | PostgreSQL |
| Authentication | JWT |
| Password Security | Argon2 |
| API Documentation | Swagger / OpenAPI |
| Containerization | Docker, Docker Compose |

---

## 🏗️ System Architecture

```text
                 STUDENT ATTENDANCE SYSTEM
                            |
              +-------------+-------------+
              |                           |
          FRONTEND                    BACKEND
              |                           |
       React + TypeScript              FastAPI
              |                           |
       Tailwind CSS                Authentication
              |                    Business Logic
              |                    Role-Based Access
              |                           |
              +---------- REST API -------+
                                          |
                                      PostgreSQL
                                          |
                               Attendance & User Data
```

---

## 👥 User Roles

| Role | Responsibilities |
|---|---|
| Admin | User, student, teacher, class, and attendance management |
| Teacher | View assigned classes and mark attendance |
| Student | View personal attendance records and reports |

---

## 📁 Project Structure

```text
Student-Attendance-System/
│
├── frontend/
│   ├── src/
│   ├── public/
│   ├── package.json
│   └── .env.example
│
├── backend/
│   ├── app/
│   └── requirements.txt
│
├── docker-compose.yml
├── .env.example
├── .gitignore
└── README.md
```

---

## ⚙️ Installation & Setup

### Prerequisites

Make sure the following tools are installed:

- Node.js 20+
- Python 3.11+
- PostgreSQL 14+
- npm
- Docker Desktop (optional)

### 1. Clone the Repository

```bash
git clone https://github.com/Kanishka1508/Student-Attendance-System.git

cd Student-Attendance-System
```

### 2. Configure Environment Variables

Create your environment file from the example:

```powershell
Copy-Item .env.example .env
```

Update the required configuration:

- PostgreSQL connection URL.
- JWT secret key.
- Application security settings.

For frontend configuration, use the environment example provided inside the `frontend/` directory.

### 3. Start the Database

If using Docker:

```bash
docker compose up -d db
```

Alternatively, configure a locally installed PostgreSQL instance.

### 4. Backend Setup

<<<<<<< HEAD
Create a Python virtual environment:

```powershell
py -m venv .venv
```

Activate the environment:

```powershell
.venv\Scripts\activate
```

Install dependencies:

```powershell
pip install -r backend\requirements.txt
```

Configure the Python application path:

```powershell
$env:PYTHONPATH = "backend"
```

Create the initial administrator account:

```powershell
py -m app.cli
```

Start the FastAPI server:

```powershell
py -m uvicorn app.main:app --reload --app-dir backend
```

Backend URL:

http://localhost:8000

API Documentation:

http://localhost:8000/docs

### 5. Frontend Setup

Open a new terminal:

```powershell
cd frontend
npm install
```

Configure the frontend environment variables using its `.env.example` file.

Start the development server:

```powershell
npm run dev
```

Frontend URL:

http://localhost:5173

---

## 🔌 API Documentation

The backend provides REST APIs for authentication, user management, student and teacher management, classes, and attendance operations.

Interactive API documentation is available through FastAPI Swagger:

**http://localhost:8000/docs**

---

## 🔒 Security

Security is an important part of the application.

- JWT-based authentication.
- Argon2 password hashing.
- Role-based API authorization.
- Protected frontend routes.
- Environment-based configuration.
- Secure database integration.

Never commit `.env` files, passwords, or API secrets to GitHub.
---

## 🎯 Project Objective

The goal of the Student Attendance System is to replace manual attendance tracking with a centralized digital solution.

By providing dedicated dashboards for administrators, teachers, and students, the platform aims to improve attendance accuracy, simplify record management, and make attendance information easily accessible.

---

## 👨‍💻 Author

**Kanishka**

---
=======
The schema is created on API startup for a new database. For a containerized deployment, configure `POSTGRES_PASSWORD`, `JWT_SECRET_KEY`, `PGADMIN_DEFAULT_EMAIL`, and `PGADMIN_DEFAULT_PASSWORD` in `.env`, then run `docker compose up --build -d`. Open the app at `http://localhost:5173`, API docs at `http://localhost:8000/docs`, and pgAdmin at `http://localhost:5050`. Create an administrator with `docker compose exec api python -m app.cli`. In pgAdmin, register a server using host `db`, port `5432`, database `attendance`, and username `attendance`; use the `POSTGRES_PASSWORD` from `.env`. The database and pgAdmin ports are bound to localhost only. Use managed PostgreSQL backups and a migration tool such as Alembic before production schema evolution. For production, deploy the frontend and API over HTTPS, use a dedicated database role and strong secret key, and restrict network access to PostgreSQL.
>>>>>>> e6f39ec (Docker updates)
