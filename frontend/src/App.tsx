import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  AttendanceRecord,
  AttendanceStatus,
  ClassGroup,
  Dashboard,
  downloadReport,
  request,
  Student,
  User,
} from "./api";

type View = "Overview" | "Students" | "Classes" | "Attendance" | "Reports" | "Users";
type StatusMap = Record<number, AttendanceStatus>;

const today = new Date().toISOString().slice(0, 10);
const monthStart = `${today.slice(0, 7)}-01`;
const statusStyles: Record<AttendanceStatus, string> = {
  present: "bg-emerald-50 text-emerald-700",
  absent: "bg-rose-50 text-rose-700",
  late: "bg-amber-50 text-amber-700",
};

function App() {
  const [token, setToken] = useState(() => localStorage.getItem("attendance_token") ?? "");
  const [user, setUser] = useState<User | null>(null);
  const [view, setView] = useState<View>("Overview");
  const [mobileNav, setMobileNav] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [search, setSearch] = useState("");
  const [selectedClass, setSelectedClass] = useState<number | "">("");
  const [attendanceDate, setAttendanceDate] = useState(today);
  const [roster, setRoster] = useState<Student[]>([]);
  const [statuses, setStatuses] = useState<StatusMap>({});
  const [reportRows, setReportRows] = useState<AttendanceRecord[]>([]);
  const [reportStart, setReportStart] = useState(monthStart);
  const [reportEnd, setReportEnd] = useState(today);
  const [reportClass, setReportClass] = useState<number | "">("");

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3000);
  };

  const loadWorkspace = useCallback(async (activeToken: string, activeUser: User) => {
    setLoading(true);
    setError("");
    try {
      const [summary, classRows] = await Promise.all([
        request<Dashboard>("/dashboard", activeToken),
        request<ClassGroup[]>("/classes", activeToken),
      ]);
      setDashboard(summary);
      setClasses(classRows);
      if (activeUser.role !== "student") {
        const studentRows = await request<Student[]>("/students", activeToken);
        setStudents(studentRows);
      }
      if (activeUser.role === "admin") {
        setUsers(await request<User[]>("/users", activeToken));
      }
      if (classRows.length && selectedClass === "") setSelectedClass(classRows[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your workspace");
    } finally {
      setLoading(false);
    }
  }, []);

  const signOut = useCallback(() => {
    localStorage.removeItem("attendance_token");
    setToken("");
    setUser(null);
    setDashboard(null);
  }, []);

  useEffect(() => {
    if (!token) return;
    request<User>("/auth/me", token)
      .then((activeUser) => {
        setUser(activeUser);
        void loadWorkspace(token, activeUser);
      })
      .catch(() => signOut());
  }, [token, loadWorkspace, signOut]);

  useEffect(() => {
    if (!token || !user || !selectedClass || user.role === "student") return;
    let cancelled = false;
    const params = new URLSearchParams({ class_id: String(selectedClass) });
    Promise.all([
      request<Student[]>(`/students?${params}`, token),
      request<AttendanceRecord[]>(
        `/attendance/classes/${selectedClass}?attendance_date=${attendanceDate}`,
        token,
      ),
    ])
      .then(([classStudents, records]) => {
        if (cancelled) return;
        setRoster(classStudents);
        setStatuses(
          Object.fromEntries(
            classStudents.map((student) => [
              student.id,
              records.find((record) => record.student_id === student.id)?.status ?? "present",
            ]),
          ),
        );
      })
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "Could not load attendance"),
      );
    return () => {
      cancelled = true;
    };
  }, [token, user, selectedClass, attendanceDate]);

  const navItems = useMemo(() => {
    if (user?.role === "student") return ["Overview", "Reports"] as View[];
    return user?.role === "teacher"
      ? (["Overview", "Students", "Classes", "Attendance", "Reports"] as View[])
      : (["Overview", "Students", "Classes", "Attendance", "Reports", "Users"] as View[]);
  }, [user?.role]);

  const refresh = async () => {
    if (token && user) await loadWorkspace(token, user);
  };

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const body = new URLSearchParams();
    body.set("username", String(form.get("username") ?? ""));
    body.set("password", String(form.get("password") ?? ""));
    setLoading(true);
    try {
      const result = await request<{ access_token: string; user: User }>("/auth/token", undefined, {
        method: "POST",
        body,
      });
      localStorage.setItem("attendance_token", result.access_token);
      setUser(result.user);
      setToken(result.access_token);
      setView("Overview");
      flash(`Welcome back, ${result.user.full_name.split(" ")[0]}`);
      await loadWorkspace(result.access_token, result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setLoading(false);
    }
  }

  async function submitStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const values = new FormData(event.currentTarget);
    try {
      await request<Student>("/students", token, {
        method: "POST",
        body: JSON.stringify({
          student_number: values.get("student_number"),
          full_name: values.get("full_name"),
          email: values.get("email"),
          class_id: values.get("class_id") ? Number(values.get("class_id")) : null,
          user_id: values.get("user_id") ? Number(values.get("user_id")) : null,
        }),
      });
      event.currentTarget.reset();
      flash("Student added successfully");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add student");
    }
  }

  async function editStudent(student: Student) {
    const fullName = window.prompt("Student name", student.full_name);
    if (fullName === null) return;
    const email = window.prompt("Student email", student.email);
    if (email === null) return;
    try {
      await request(`/students/${student.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ full_name: fullName, email }),
      });
      flash("Student updated");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update student");
    }
  }

  async function deleteStudent(student: Student) {
    if (!window.confirm(`Remove ${student.full_name} and their attendance history?`)) return;
    try {
      await request(`/students/${student.id}`, token, { method: "DELETE" });
      flash("Student removed");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove student");
    }
  }

  async function submitClass(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const payload = {
      name: values.get("name"),
      department: values.get("department"),
      section: values.get("section"),
      teacher_id: values.get("teacher_id") ? Number(values.get("teacher_id")) : null,
    };
    try {
      await request("/classes", token, { method: "POST", body: JSON.stringify(payload) });
      event.currentTarget.reset();
      flash("Class created");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create class");
    }
  }

  async function submitUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    try {
      await request("/users", token, {
        method: "POST",
        body: JSON.stringify({
          username: values.get("username"),
          email: values.get("email"),
          full_name: values.get("full_name"),
          password: values.get("password"),
          role: values.get("role"),
        }),
      });
      event.currentTarget.reset();
      flash("Account created");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account");
    }
  }

  async function removeUser(account: User) {
    if (!window.confirm(`Delete the account for ${account.full_name}?`)) return;
    try {
      await request(`/users/${account.id}`, token, { method: "DELETE" });
      flash("Account deleted");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete account");
    }
  }

  async function saveAttendance() {
    if (!selectedClass) return;
    try {
      await request(`/attendance/classes/${selectedClass}`, token, {
        method: "PUT",
        body: JSON.stringify({
          attendance_date: attendanceDate,
          entries: roster.map((student) => ({
            student_id: student.id,
            status: statuses[student.id] ?? "present",
          })),
        }),
      });
      flash("Attendance saved");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save attendance");
    }
  }

  async function loadReport() {
    try {
      const query = new URLSearchParams({ start_date: reportStart, end_date: reportEnd });
      if (reportClass) query.set("class_id", String(reportClass));
      setReportRows(await request<AttendanceRecord[]>(`/reports/attendance?${query}`, token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load report");
    }
  }

  async function exportReport(format: "csv" | "xlsx") {
    try {
      await downloadReport(
        token,
        reportStart,
        reportEnd,
        format,
        reportClass === "" ? undefined : reportClass,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    }
  }

  if (!token || !user) {
    return (
      <Login
        error={error}
        loading={loading}
        onSubmit={handleLogin}
        onDismiss={() => setError("")}
      />
    );
  }

  return (
    <div className="min-h-screen bg-canvas">
      {mobileNav && (
        <button
          aria-label="Close menu overlay"
          className="fixed inset-0 z-30 bg-slate-950/35 lg:hidden"
          onClick={() => setMobileNav(false)}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col border-r border-slate-200/80 bg-white px-5 py-6 transition-transform lg:translate-x-0 ${
          mobileNav ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <a className="mb-10 flex items-center gap-3 px-1" href="#" onClick={() => setView("Overview")}>
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand text-white">
            <GraduationCap size={22} />
          </div>
          <div>
            <div className="text-[17px] font-extrabold tracking-tight text-ink">Attendly</div>
            <div className="text-[11px] font-medium tracking-wide text-slate-400">CAMPUS PORTAL</div>
          </div>
        </a>
        <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[.16em] text-slate-400">Workspace</p>
        <nav className="space-y-1">
          {navItems.map((item) => (
            <button
              key={item}
              onClick={() => {
                setView(item);
                setMobileNav(false);
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-semibold transition ${
                view === item
                  ? "bg-indigo-50 text-brand"
                  : "text-slate-500 hover:bg-slate-50 hover:text-ink"
              }`}
            >
              {item === "Overview" && <LayoutDashboard size={17} />}
              {item === "Students" && <GraduationCap size={17} />}
              {item === "Classes" && <BookOpen size={17} />}
              {item === "Attendance" && <ClipboardCheck size={17} />}
              {item === "Reports" && <Activity size={17} />}
              {item === "Users" && <Users size={17} />}
              {item}
            </button>
          ))}
        </nav>
        <div className="mt-auto rounded-2xl bg-slate-50 p-4">
          <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-brand">
            {user.full_name.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase()}
          </div>
          <p className="truncate text-sm font-bold text-ink">{user.full_name}</p>
          <p className="mt-0.5 text-xs capitalize text-slate-500">{user.role} account</p>
          <button
            onClick={signOut}
            className="mt-4 flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-rose-600"
          >
            <LogOut size={14} /> Sign out
          </button>
        </div>
      </aside>

      <main className="min-h-screen lg:pl-[260px]">
        <header className="sticky top-0 z-20 flex h-[76px] items-center justify-between border-b border-slate-200/70 bg-white/90 px-5 backdrop-blur-md sm:px-8">
          <div className="flex items-center gap-3">
            <button className="rounded-lg p-2 text-slate-500 lg:hidden" onClick={() => setMobileNav(true)} aria-label="Open menu">
              <Menu size={20} />
            </button>
            <div>
              <p className="text-[11px] font-semibold text-slate-400">Campus / {view}</p>
              <h1 className="mt-0.5 text-[18px] font-bold tracking-tight text-ink">{view}</h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-bold capitalize text-brand sm:inline-flex">
              {user.role}
            </span>
            <div className="grid h-9 w-9 place-items-center rounded-full bg-indigo-100 text-xs font-bold text-brand">
              {user.full_name.charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1400px] px-5 py-7 sm:px-8 sm:py-9">
          {error && <Alert tone="error" onDismiss={() => setError("")}>{error}</Alert>}
          {notice && <Alert tone="success" onDismiss={() => setNotice("")}>{notice}</Alert>}
          {loading && <p className="mb-4 text-sm text-slate-500">Syncing your workspace…</p>}
          {view === "Overview" && dashboard && (
            <Overview
              user={user}
              dashboard={dashboard}
              classes={classes}
              onNavigate={setView}
            />
          )}
          {view === "Students" && (
            <StudentsView
              user={user}
              students={students}
              classes={classes}
              studentAccounts={users.filter((account) => account.role === "student" && account.is_active)}
              search={search}
              onSearch={setSearch}
              onCreate={submitStudent}
              onEdit={editStudent}
              onDelete={deleteStudent}
            />
          )}
          {view === "Classes" && (
            <ClassesView
              user={user}
              classes={classes}
              teachers={users.filter((account) => account.role === "teacher" && account.is_active)}
              onCreate={submitClass}
              onDelete={async (group) => {
                if (!window.confirm(`Delete ${group.name}?`)) return;
                try {
                  await request(`/classes/${group.id}`, token, { method: "DELETE" });
                  flash("Class deleted");
                  await refresh();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not delete class");
                }
              }}
              onEdit={async (group) => {
                const name = window.prompt("Class name", group.name);
                if (name === null) return;
                try {
                  await request(`/classes/${group.id}`, token, {
                    method: "PATCH",
                    body: JSON.stringify({
                      name,
                      department: group.department,
                      section: group.section,
                      teacher_id: group.teacher_id,
                    }),
                  });
                  flash("Class updated");
                  await refresh();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not update class");
                }
              }}
            />
          )}
          {view === "Attendance" && (
            <AttendanceView
              classes={classes}
              students={roster}
              statuses={statuses}
              selectedClass={selectedClass}
              attendanceDate={attendanceDate}
              onClassChange={setSelectedClass}
              onDateChange={setAttendanceDate}
              onStatusChange={(id, value) => setStatuses((current) => ({ ...current, [id]: value }))}
              onSave={saveAttendance}
            />
          )}
          {view === "Reports" && (
            <ReportsView
              rows={reportRows}
              classes={user.role === "student" ? [] : classes}
              start={reportStart}
              end={reportEnd}
              selectedClass={reportClass}
              onStart={setReportStart}
              onEnd={setReportEnd}
              onClass={setReportClass}
              onLoad={loadReport}
              onExport={exportReport}
            />
          )}
          {view === "Users" && user.role === "admin" && (
            <UsersView
              users={users}
              onCreate={submitUser}
              onDelete={removeUser}
              onToggle={async (account) => {
                try {
                  await request(`/users/${account.id}`, token, {
                    method: "PATCH",
                    body: JSON.stringify({ is_active: !account.is_active }),
                  });
                  flash(account.is_active ? "Account deactivated" : "Account activated");
                  await refresh();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not update account");
                }
              }}
            />
          )}
        </div>
      </main>
    </div>
  );
}

function Login({
  error,
  loading,
  onSubmit,
  onDismiss,
}: {
  error: string;
  loading: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onDismiss: () => void;
}) {
  return (
    <div className="flex min-h-screen bg-white">
      <div className="relative hidden overflow-hidden bg-[#17213c] px-14 py-12 text-white lg:flex lg:w-[48%] lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-28 h-[430px] w-[430px] rounded-full border border-white/10" />
        <div className="absolute -right-10 -top-14 h-[310px] w-[310px] rounded-full border border-white/10" />
        <div className="absolute -bottom-40 -left-32 h-[420px] w-[420px] rounded-full bg-indigo-500/20 blur-2xl" />
        <div className="relative flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-500">
            <GraduationCap size={23} />
          </div>
          <span className="text-lg font-extrabold tracking-tight">Attendly</span>
        </div>
        <div className="relative max-w-lg pb-8">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-indigo-100">
            <ShieldCheck size={14} /> A clearer view of every school day
          </div>
          <h1 className="text-5xl font-bold leading-[1.12] tracking-tight">
            Attendance, <span className="text-indigo-300">made simple.</span>
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-7 text-slate-300">
            A thoughtful workspace for teachers, students and administrators to keep every class connected.
          </p>
          <div className="mt-12 flex items-center gap-4">
            <div className="flex -space-x-2">
              {["A", "M", "J", "S"].map((letter, index) => (
                <div key={letter} className={`grid h-9 w-9 place-items-center rounded-full border-2 border-[#17213c] text-xs font-bold ${["bg-rose-300", "bg-amber-300", "bg-teal-300", "bg-indigo-300"][index]}`}>
                  {letter}
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-300">Built for the people who make a campus work.</p>
          </div>
        </div>
        <p className="relative text-xs text-slate-400">© {new Date().getFullYear()} Attendly · Secure campus access</p>
      </div>
      <div className="flex flex-1 items-center justify-center px-6 py-12">
        <form onSubmit={onSubmit} className="w-full max-w-[390px]">
          <div className="mb-8 grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-brand lg:hidden">
            <GraduationCap size={25} />
          </div>
          <p className="text-sm font-bold text-brand">WELCOME BACK</p>
          <h2 className="mt-2 text-[32px] font-bold tracking-tight text-ink">Sign in to Attendly</h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">Use your campus account to continue.</p>
          {error && <Alert tone="error" onDismiss={onDismiss}>{error}</Alert>}
          <label className="mt-8 block text-sm font-semibold text-slate-700">
            Username
            <input
              required
              name="username"
              autoComplete="username"
              className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
              placeholder="Your campus username"
            />
          </label>
          <label className="mt-5 block text-sm font-semibold text-slate-700">
            Password
            <input
              required
              name="password"
              type="password"
              autoComplete="current-password"
              className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
              placeholder="Enter your password"
            />
          </label>
          <button disabled={loading} className="mt-7 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-bold text-white shadow-lg shadow-indigo-200 transition hover:bg-indigo-700">
            {loading ? "Signing in…" : "Sign in"} {!loading && <ChevronDown className="-rotate-90" size={16} />}
          </button>
          <p className="mt-6 text-center text-xs leading-5 text-slate-400">
            Need access? Ask your campus administrator to create an account.
          </p>
        </form>
      </div>
    </div>
  );
}

function Overview({
  user,
  dashboard,
  classes,
  onNavigate,
}: {
  user: User;
  dashboard: Dashboard;
  classes: ClassGroup[];
  onNavigate: (view: View) => void;
}) {
  const cards = [
    { label: user.role === "student" ? "My profile" : "Total students", value: dashboard.students, icon: GraduationCap, tint: "bg-indigo-50 text-brand", delta: user.role === "student" ? "Your attendance profile" : "Enrolled across campus" },
    { label: "Classes", value: dashboard.classes, icon: BookOpen, tint: "bg-sky-50 text-sky-600", delta: "Active learning groups" },
    { label: "Present today", value: dashboard.present_today, icon: Check, tint: "bg-emerald-50 text-emerald-600", delta: `${dashboard.late_today} marked late` },
    { label: "Attendance rate", value: `${dashboard.attendance_rate}%`, icon: Activity, tint: "bg-amber-50 text-amber-600", delta: `${dashboard.absent_today} absent today` },
  ];
  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">{new Intl.DateTimeFormat(undefined, { dateStyle: "full" }).format(new Date())}</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-ink">Good day, {user.full_name.split(" ")[0]} <span aria-hidden="true">✦</span></h2>
          <p className="mt-1 text-sm text-slate-500">Here’s what’s happening in your campus today.</p>
        </div>
        {user.role !== "student" && (
          <button onClick={() => onNavigate("Attendance")} className="inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700">
            <ClipboardCheck size={16} /> Mark attendance
          </button>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, tint, delta }) => (
          <div key={label} className="rounded-2xl border border-slate-100 bg-white p-5 shadow-card">
            <div className="flex items-start justify-between">
              <div><p className="text-[13px] font-medium text-slate-500">{label}</p><p className="mt-3 text-[28px] font-bold tracking-tight text-ink">{value}</p></div>
              <div className={`grid h-10 w-10 place-items-center rounded-xl ${tint}`}><Icon size={19} /></div>
            </div>
            <p className="mt-4 text-xs text-slate-400">{delta}</p>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-card sm:p-6">
          <div className="mb-5 flex items-center justify-between">
            <div><h3 className="font-bold text-ink">Your classes</h3><p className="mt-1 text-xs text-slate-400">{classes.length} learning groups</p></div>
            <button onClick={() => onNavigate("Classes")} className="text-xs font-bold text-brand hover:text-indigo-700">View classes</button>
          </div>
          {classes.length ? (
            <div className="space-y-3">
              {classes.slice(0, 5).map((group) => (
                <div key={group.id} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3.5">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-brand"><BookOpen size={18} /></div>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{group.name} <span className="font-normal text-slate-400">· {group.section}</span></p><p className="mt-1 text-xs text-slate-500">{group.department} · {group.student_count} students</p></div>
                  <span className="hidden text-xs text-slate-400 sm:block">{group.teacher_name ?? "Teacher unassigned"}</span>
                </div>
              ))}
            </div>
          ) : <EmptyState text="No classes are assigned to your account yet." />}
        </section>
        <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-card sm:p-6">
          <h3 className="font-bold text-ink">Today at a glance</h3>
          <p className="mt-1 text-xs text-slate-400">Records saved for today</p>
          <div className="mt-6 space-y-5">
            <ProgressRow label="Present" count={dashboard.present_today} total={dashboard.present_today + dashboard.absent_today + dashboard.late_today} color="bg-emerald-500" />
            <ProgressRow label="Late" count={dashboard.late_today} total={dashboard.present_today + dashboard.absent_today + dashboard.late_today} color="bg-amber-400" />
            <ProgressRow label="Absent" count={dashboard.absent_today} total={dashboard.present_today + dashboard.absent_today + dashboard.late_today} color="bg-rose-400" />
          </div>
          <div className="mt-7 rounded-xl bg-indigo-50/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-indigo-900"><CalendarDays size={16} /> Keep your records up to date</div>
            <p className="mt-1.5 text-xs leading-5 text-indigo-800/70">Attendance is saved by class and date, and can be updated whenever needed.</p>
          </div>
        </section>
      </div>
    </>
  );
}

function ProgressRow({ label, count, total, color }: { label: string; count: number; total: number; color: string }) {
  const width = total ? `${(count * 100) / total}%` : "0%";
  return <div><div className="mb-2 flex justify-between text-xs"><span className="font-medium text-slate-600">{label}</span><span className="font-bold text-ink">{count}</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${color}`} style={{ width }} /></div></div>;
}

function StudentsView({
  user,
  students,
  classes,
  studentAccounts,
  search,
  onSearch,
  onCreate,
  onEdit,
  onDelete,
}: {
  user: User;
  students: Student[];
  classes: ClassGroup[];
  studentAccounts: User[];
  search: string;
  onSearch: (value: string) => void;
  onCreate: (event: FormEvent<HTMLFormElement>) => void;
  onEdit: (student: Student) => void;
  onDelete: (student: Student) => void;
}) {
  const filtered = students.filter((student) =>
    `${student.full_name} ${student.student_number} ${student.email}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <div className="space-y-5">
      {user.role === "admin" && (
        <Panel title="Add a student" subtitle="Add a student record and optionally assign a class">
          <form onSubmit={onCreate} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <input required name="student_number" placeholder="Student ID" className="field" />
            <input required name="full_name" placeholder="Full name" className="field" />
            <input required type="email" name="email" placeholder="Email address" className="field" />
            <select name="class_id" className="field"><option value="">Unassigned class</option>{classes.map((group) => <option key={group.id} value={group.id}>{group.name} · {group.section}</option>)}</select>
            <select name="user_id" className="field"><option value="">No login account</option>{studentAccounts.map((account) => <option key={account.id} value={account.id}>{account.full_name} · {account.username}</option>)}</select>
            <button className="primary-button"><Plus size={16} /> Add student</button>
          </form>
        </Panel>
      )}
      <Panel title="Student directory" subtitle={`${filtered.length} student records`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-xs"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} /><input value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Search name, ID or email" className="field pl-9" /></div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead><tr className="border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-400"><th className="pb-3 font-semibold">Student</th><th className="pb-3 font-semibold">Student ID</th><th className="pb-3 font-semibold">Class</th><th className="pb-3 font-semibold">Account</th>{user.role === "admin" && <th className="pb-3 text-right font-semibold">Actions</th>}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((student) => <tr key={student.id}><td className="py-3.5"><p className="font-semibold text-ink">{student.full_name}</p><p className="mt-0.5 text-xs text-slate-400">{student.email}</p></td><td className="py-3.5 text-slate-600">{student.student_number}</td><td className="py-3.5 text-slate-600">{student.class_name ?? "Unassigned"}</td><td className="py-3.5"><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${student.user_id ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{student.user_id ? "Linked" : "No login"}</span></td>{user.role === "admin" && <td className="py-3.5 text-right"><button onClick={() => onEdit(student)} className="px-2 text-xs font-semibold text-brand hover:underline">Edit</button><button onClick={() => onDelete(student)} className="px-2 text-xs font-semibold text-rose-600 hover:underline">Delete</button></td>}</tr>)}
            </tbody>
          </table>
          {!filtered.length && <EmptyState text="No students match your search." />}
        </div>
      </Panel>
    </div>
  );
}

function ClassesView({
  user,
  classes,
  teachers,
  onCreate,
  onDelete,
  onEdit,
}: {
  user: User;
  classes: ClassGroup[];
  teachers: User[];
  onCreate: (event: FormEvent<HTMLFormElement>) => void;
  onDelete: (group: ClassGroup) => void;
  onEdit: (group: ClassGroup) => void;
}) {
  return (
    <div className="space-y-5">
      {user.role === "admin" && <Panel title="Create a class" subtitle="Set up a department, section and teacher assignment"><form onSubmit={onCreate} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><input required name="name" placeholder="Class name" className="field" /><input required name="department" placeholder="Department" className="field" /><input required name="section" placeholder="Section" className="field" /><select name="teacher_id" className="field"><option value="">No teacher assigned</option>{teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.full_name}</option>)}</select><button className="primary-button"><Plus size={16} /> Create class</button></form></Panel>}
      <Panel title="Classes & sections" subtitle={`${classes.length} class groups`}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {classes.map((group) => <div key={group.id} className="rounded-xl border border-slate-100 p-4"><div className="flex items-start justify-between"><div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-brand"><BookOpen size={18} /></div>{user.role === "admin" && <div><button onClick={() => onEdit(group)} className="px-2 text-xs font-semibold text-brand">Edit</button><button onClick={() => onDelete(group)} className="px-2 text-xs font-semibold text-rose-600">Delete</button></div>}</div><h3 className="mt-4 font-bold text-ink">{group.name}</h3><p className="mt-1 text-xs text-slate-500">{group.department} · Section {group.section}</p><div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs"><span className="text-slate-500">{group.teacher_name ?? "Teacher unassigned"}</span><span className="font-semibold text-ink">{group.student_count} students</span></div></div>)}
        </div>
        {!classes.length && <EmptyState text="No classes have been created or assigned." />}
      </Panel>
    </div>
  );
}

function AttendanceView({
  classes,
  students,
  statuses,
  selectedClass,
  attendanceDate,
  onClassChange,
  onDateChange,
  onStatusChange,
  onSave,
}: {
  classes: ClassGroup[];
  students: Student[];
  statuses: StatusMap;
  selectedClass: number | "";
  attendanceDate: string;
  onClassChange: (value: number | "") => void;
  onDateChange: (value: string) => void;
  onStatusChange: (id: number, value: AttendanceStatus) => void;
  onSave: () => void;
}) {
  return (
    <Panel title="Daily attendance" subtitle="Mark and update attendance by class and date">
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <label className="min-w-[220px] flex-1 text-xs font-semibold text-slate-500">Class<select value={selectedClass} onChange={(e) => onClassChange(e.target.value ? Number(e.target.value) : "")} className="field mt-1.5"><option value="">Select a class</option>{classes.map((group) => <option key={group.id} value={group.id}>{group.name} · {group.section}</option>)}</select></label>
        <label className="text-xs font-semibold text-slate-500">Attendance date<input type="date" value={attendanceDate} onChange={(e) => onDateChange(e.target.value)} className="field mt-1.5" /></label>
        <button disabled={!students.length} onClick={onSave} className="primary-button"><Check size={16} /> Save attendance</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[600px] text-left text-sm"><thead><tr className="border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-400"><th className="pb-3 font-semibold">Student</th><th className="pb-3 font-semibold">Student ID</th><th className="pb-3 font-semibold">Attendance status</th></tr></thead><tbody className="divide-y divide-slate-100">{students.map((student) => <tr key={student.id}><td className="py-3.5 font-semibold text-ink">{student.full_name}</td><td className="py-3.5 text-slate-500">{student.student_number}</td><td className="py-3.5"><select value={statuses[student.id] ?? "present"} onChange={(e) => onStatusChange(student.id, e.target.value as AttendanceStatus)} className={`rounded-lg border-0 px-3 py-2 text-xs font-bold capitalize outline-none ${statusStyles[statuses[student.id] ?? "present"]}`}><option value="present">Present</option><option value="absent">Absent</option><option value="late">Late</option></select></td></tr>)}</tbody></table>
        {!students.length && <EmptyState text={selectedClass ? "No students are assigned to this class." : "Choose a class to load its student roster."} />}
      </div>
    </Panel>
  );
}

function ReportsView({
  rows,
  classes,
  start,
  end,
  selectedClass,
  onStart,
  onEnd,
  onClass,
  onLoad,
  onExport,
}: {
  rows: AttendanceRecord[];
  classes: ClassGroup[];
  start: string;
  end: string;
  selectedClass: number | "";
  onStart: (value: string) => void;
  onEnd: (value: string) => void;
  onClass: (value: number | "") => void;
  onLoad: () => void;
  onExport: (format: "csv" | "xlsx") => void;
}) {
  const present = rows.filter((row) => row.status === "present").length;
  const late = rows.filter((row) => row.status === "late").length;
  const rate = rows.length ? Math.round(((present + late) * 100) / rows.length) : 0;
  return (
    <div className="space-y-5">
      <Panel title="Attendance reports" subtitle="Review daily, weekly or monthly attendance records">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-slate-500">From<input type="date" value={start} onChange={(e) => onStart(e.target.value)} className="field mt-1.5" /></label>
          <label className="text-xs font-semibold text-slate-500">To<input type="date" value={end} onChange={(e) => onEnd(e.target.value)} className="field mt-1.5" /></label>
          {classes.length > 0 && <label className="min-w-[180px] flex-1 text-xs font-semibold text-slate-500">Class<select value={selectedClass} onChange={(e) => onClass(e.target.value ? Number(e.target.value) : "")} className="field mt-1.5"><option value="">All my classes</option>{classes.map((group) => <option key={group.id} value={group.id}>{group.name} · {group.section}</option>)}</select></label>}
          <button onClick={onLoad} className="primary-button"><Search size={16} /> Generate</button>
          <button onClick={() => onExport("csv")} className="secondary-button"><ArrowDownToLine size={15} /> CSV</button>
          <button onClick={() => onExport("xlsx")} className="secondary-button"><ArrowDownToLine size={15} /> Excel</button>
        </div>
      </Panel>
      <div className="grid gap-4 sm:grid-cols-3">
        <MiniStat label="Attendance records" value={rows.length} />
        <MiniStat label="Present / late" value={`${present} / ${late}`} />
        <MiniStat label="Attendance rate" value={`${rate}%`} />
      </div>
      <Panel title="Report results" subtitle={`${rows.length} saved records`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[650px] text-left text-sm"><thead><tr className="border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-400"><th className="pb-3 font-semibold">Student</th><th className="pb-3 font-semibold">Class</th><th className="pb-3 font-semibold">Date</th><th className="pb-3 font-semibold">Status</th></tr></thead><tbody className="divide-y divide-slate-100">{rows.map((row) => <tr key={row.id}><td className="py-3.5"><p className="font-semibold text-ink">{row.student_name}</p><p className="text-xs text-slate-400">{row.student_number}</p></td><td className="py-3.5 text-slate-500">{row.class_name ?? "—"}</td><td className="py-3.5 text-slate-500">{row.attendance_date}</td><td className="py-3.5"><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold capitalize ${statusStyles[row.status]}`}>{row.status}</span></td></tr>)}</tbody></table>
          {!rows.length && <EmptyState text="Choose a date range and generate a report." />}
        </div>
      </Panel>
    </div>
  );
}

function UsersView({ users, onCreate, onDelete, onToggle }: { users: User[]; onCreate: (event: FormEvent<HTMLFormElement>) => void; onDelete: (account: User) => void; onToggle: (account: User) => void }) {
  return (
    <div className="space-y-5">
      <Panel title="Create an account" subtitle="Add administrator, teacher or student login access">
        <form onSubmit={onCreate} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <input required name="full_name" placeholder="Full name" className="field" />
          <input required name="username" minLength={3} placeholder="Username" className="field" />
          <input required type="email" name="email" placeholder="Email address" className="field" />
          <input required name="password" type="password" minLength={10} placeholder="Temporary password (10+ chars)" className="field" />
          <select name="role" className="field"><option value="teacher">Teacher</option><option value="student">Student</option><option value="admin">Admin</option></select>
          <button className="primary-button"><Plus size={16} /> Create account</button>
        </form>
      </Panel>
      <Panel title="User directory" subtitle={`${users.length} accounts`}>
        <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead><tr className="border-b border-slate-100 text-[11px] uppercase tracking-wider text-slate-400"><th className="pb-3 font-semibold">Account</th><th className="pb-3 font-semibold">Username</th><th className="pb-3 font-semibold">Role</th><th className="pb-3 font-semibold">Status</th><th className="pb-3 text-right font-semibold">Actions</th></tr></thead><tbody className="divide-y divide-slate-100">{users.map((account) => <tr key={account.id}><td className="py-3.5"><p className="font-semibold text-ink">{account.full_name}</p><p className="text-xs text-slate-400">{account.email}</p></td><td className="py-3.5 text-slate-600">{account.username}</td><td className="py-3.5 capitalize text-slate-600">{account.role}</td><td className="py-3.5"><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${account.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{account.is_active ? "Active" : "Inactive"}</span></td><td className="py-3.5 text-right"><button onClick={() => onToggle(account)} className="px-2 text-xs font-semibold text-brand hover:underline">{account.is_active ? "Deactivate" : "Activate"}</button><button onClick={() => onDelete(account)} className="px-2 text-xs font-semibold text-rose-600 hover:underline">Delete</button></td></tr>)}</tbody></table></div>
      </Panel>
    </div>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-card sm:p-6"><div className="mb-5"><h2 className="font-bold text-ink">{title}</h2><p className="mt-1 text-xs text-slate-400">{subtitle}</p></div>{children}</section>;
}

function MiniStat({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-card"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold tracking-tight text-ink">{value}</p></div>;
}

function EmptyState({ text }: { text: string }) {
  return <div className="flex flex-col items-center justify-center py-10 text-center"><div className="grid h-11 w-11 place-items-center rounded-2xl bg-slate-50 text-slate-400"><Settings2 size={19} /></div><p className="mt-3 text-sm font-semibold text-slate-600">{text}</p></div>;
}

function Alert({ children, tone, onDismiss }: { children: React.ReactNode; tone: "error" | "success"; onDismiss: () => void }) {
  return <div className={`mb-4 flex items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm ${tone === "error" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}><span>{children}</span><button onClick={onDismiss} aria-label="Dismiss notification"><X size={16} /></button></div>;
}

export default App;
