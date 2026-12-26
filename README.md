<<<<<<< HEAD
# Student Attendance Tracker

A role-based attendance management application built with React, TypeScript, Tailwind CSS, FastAPI, and PostgreSQL. The application uses persisted database records; it does not seed demo users or attendance data.

## Requirements

- Node.js 20+
- Python 3.11+
- Docker Desktop or a PostgreSQL 14+ instance

## Local setup

1. Use `.env.example` as a template for `.env`. If `.env` already exists, preserve unrelated values and update the required settings: set unique long random values for `JWT_SECRET_KEY` and `POSTGRES_PASSWORD`. When running the API outside Docker, set the password in `DATABASE_URL` to match `POSTGRES_PASSWORD`. Keep `.env` private.
2. Start PostgreSQL: `docker compose up -d db`
3. Install the API dependencies and create the first administrator:

   ```powershell
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r backend\requirements.txt
   py -m app.cli
   ```

   Run the last command with `PYTHONPATH=backend` set, for example:

   ```powershell
   $env:PYTHONPATH = "backend"
   py -m app.cli
   ```

4. Start the API from the project root:

   ```powershell
   $env:PYTHONPATH = "backend"
   py -m uvicorn app.main:app --reload --app-dir backend
   ```

   The API is at `http://localhost:8000`; interactive API documentation is at `/docs`.
5. In a second terminal, install and start the frontend:

   ```powershell
   cd frontend
   npm install
   Copy-Item .env.example .env
   npm run dev
   ```

## First-use flow

Sign in as the administrator created by `python -m app.cli`. Add teacher and student accounts in **Users**, set up classes and teacher assignments in **Classes**, then add student records and select their login accounts from the student form. Teachers can mark attendance for their assigned classes. Students see only their own records after their login account is linked to their student record.

The API uses bearer JWT access tokens. Passwords are hashed with Argon2; account creation is administrator-only. Role restrictions are enforced in the API as well as reflected in the frontend navigation. Configure `FRONTEND_ORIGINS` for the deployed frontend URL and `VITE_API_URL` for the deployed API URL.

## API and records

- `POST /auth/token`, `GET /auth/me`, `GET /dashboard`
- `/users`, `/students`, and `/classes` for account, student, and class administration
- `GET/PUT /attendance/classes/{class_id}` for class attendance
- `GET /attendance/me` and `GET /reports/attendance` for personal and filtered records
- `GET /reports/attendance/export?format=csv|xlsx` for downloads

The schema is created on API startup for a new database. For a containerized deployment, run `docker compose up --build -d`, create the first admin with `docker compose exec api python -m app.cli`, and open `http://localhost:5173`. The database port is bound to localhost only. Use managed PostgreSQL backups and a migration tool such as Alembic before production schema evolution. For production, deploy the frontend and API over HTTPS, use a dedicated database role and strong secret key, and restrict network access to PostgreSQL.
=======
# Student-Attendance-System
>>>>>>> origin/main
