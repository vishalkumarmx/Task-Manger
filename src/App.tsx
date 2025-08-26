
import React, { useEffect, useMemo, useRef, useState } from 'react'

// ---------------- Types ----------------
type ID = string;
type TaskType = 'TASK' | 'MEETING' | 'WEEK_OFF';
type ColorKey = 'red' | 'green' | 'blue' | 'yellow';
type TaskStatus = 'NO_ACTION' | 'ACCEPTED' | 'IN_PROGRESS' | 'DONE' | 'UNDER_REVIEW' | 'COMPLETED';
type RecurrencePattern = 'NONE' | 'DAILY' | 'WEEKDAYS' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

type Recurrence = { pattern: RecurrencePattern };

type User = { id: ID; name: string; email: string; color?: string };

type EmailLog = { id: ID; to: string[]; subject: string; body: string; ts: number; meta?: Record<string, any> };

type Task = {
  id: ID;
  title: string;
  description?: string;
  date: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  endTime?: string;
  type: TaskType;
  color: ColorKey;
  status: TaskStatus;
  ownerId: ID;
  assigneeIds: ID[];
  reminders: number[]; // minutes
  recurrence?: Recurrence;
  firedReminderMinutes?: number[];
  createdAt: number;
  updatedAt: number;
};

// --------------- LocalStorage ---------------
const LS_USERS = 'tm_users_v1';
const LS_TASKS = 'tm_tasks_v1';
const LS_CURRENT = 'tm_current_user_v1';
const LS_OUTBOX = 'tm_email_outbox_v1';

const load = <T,>(k: string, fb: T): T => {
  try { const raw = localStorage.getItem(k); return raw ? JSON.parse(raw) as T : fb; } catch { return fb; }
};
const save = (k: string, v: any) => localStorage.setItem(k, JSON.stringify(v));
const uid = () => (crypto as any).randomUUID ? (crypto as any).randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);

// --------------- Helpers ---------------
const COLORS: Record<ColorKey, string> = {
  red: 'border-red-400/40 bg-red-500/10',
  green: 'border-green-400/40 bg-green-500/10',
  blue: 'border-blue-400/40 bg-blue-500/10',
  yellow: 'border-yellow-400/40 bg-yellow-500/10',
};
const STATUS_LABEL: Record<TaskStatus, string> = {
  NO_ACTION: 'No Action',
  ACCEPTED: 'Accepted',
  IN_PROGRESS: 'In Progress',
  DONE: 'Done',
  UNDER_REVIEW: 'Under Review',
  COMPLETED: 'Completed',
};
const TYPE_LABEL: Record<TaskType, string> = {
  TASK: 'Task', MEETING: 'Meeting', WEEK_OFF: 'Week-off'
};
const REMINDER_OPTIONS = [5, 15, 30, 60, 1440];

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const hhmm = (d: Date) => d.toTimeString().slice(0, 5);
const combineDateTime = (date: string, time?: string) => new Date(`${date}T${time || '00:00'}:00`);
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

const nextOccurrence = (t: Task): string | undefined => {
  const base = new Date(t.date + 'T00:00:00');
  switch (t.recurrence?.pattern) {
    case 'DAILY': return ymd(addDays(base, 1));
    case 'WEEKDAYS': {
      const day = base.getDay(); //0 Sun ... 6 Sat
      let inc = 1; if (day === 5) inc = 3; if (day === 6) inc = 2; return ymd(addDays(base, inc));
    }
    case 'WEEKLY': return ymd(addDays(base, 7));
    case 'MONTHLY': { const x = new Date(base); x.setMonth(x.getMonth() + 1); return ymd(x); }
    case 'YEARLY': { const x = new Date(base); x.setFullYear(x.getFullYear() + 1); return ymd(x); }
    default: return undefined;
  }
};

const cn = (...s: Array<string | false | undefined>) => s.filter(Boolean).join(' ');

function pushEmail(to: string[], subject: string, body: string, meta?: Record<string, any>) {
  const out = load<EmailLog[]>(LS_OUTBOX, []);
  out.unshift({ id: uid(), to, subject, body, ts: Date.now(), meta });
  save(LS_OUTBOX, out);
}

// ---------------- Seed ----------------
function ensureSeed() {
  if (!localStorage.getItem(LS_USERS)) {
    const u: User[] = [
      { id: uid(), name: 'Alice', email: 'alice@example.com', color: '#60a5fa' },
      { id: uid(), name: 'Bob', email: 'bob@example.com', color: '#34d399' },
      { id: uid(), name: 'Vikram', email: 'vikram@example.com', color: '#f87171' },
    ];
    save(LS_USERS, u); save(LS_CURRENT, u[0].id);
  }
  if (!localStorage.getItem(LS_TASKS)) {
    const users = load<User[]>(LS_USERS, []);
    const owner = users[0];
    const t: Task = {
      id: uid(),
      title: 'Kickoff with team',
      description: 'Walk through Task Manager features',
      date: ymd(new Date()),
      startTime: '10:00', endTime: '11:00',
      type: 'MEETING', color: 'blue',
      status: 'NO_ACTION',
      ownerId: owner.id,
      assigneeIds: users.map(u => u.id),
      reminders: [60, 15],
      recurrence: { pattern: 'WEEKLY' },
      createdAt: Date.now(), updatedAt: Date.now()
    };
    save(LS_TASKS, [t]);
  }
  if (!localStorage.getItem(LS_OUTBOX)) save(LS_OUTBOX, []);
}

// ---------------- UI ----------------
export default function App() {
  const [users, setUsers] = useState<User[]>(() => load<User[]>(LS_USERS, []));
  const [currentUserId, setCurrentUserId] = useState<ID>(() => load<ID | undefined>(LS_CURRENT, users[0]?.id) || users[0]?.id);
  const [tasks, setTasks] = useState<Task[]>(() => load<Task[]>(LS_TASKS, []));
  const [outbox, setOutbox] = useState<EmailLog[]>(() => load<EmailLog[]>(LS_OUTBOX, []));

  const [view, setView] = useState<'DAY' | 'LIST'>('DAY');
  const [selectedDate, setSelectedDate] = useState<string>(() => ymd(new Date()));
  const [filter, setFilter] = useState<'ALL' | 'MY' | 'DELEGATED' | 'MEETINGS'>('ALL');
  const [typeFilter, setTypeFilter] = useState<TaskType | ''>('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [showOutbox, setShowOutbox] = useState(false);
  const [showUsers, setShowUsers] = useState(false);

  const currentUser = users.find((u) => u.id === currentUserId) || users[0] || { id: "guest", name: "Guest", email: "guest@example.com" };


  // init
  useEffect(() => {
    ensureSeed();
    setUsers(load<User[]>(LS_USERS, []));
    const cu = load<ID | undefined>(LS_CURRENT, undefined);
    setCurrentUserId(cu || load<User[]>(LS_USERS, [])[0]?.id);
    setTasks(load<Task[]>(LS_TASKS, []));
    setOutbox(load<EmailLog[]>(LS_OUTBOX, []));
  }, []);

  useEffect(() => {
    ensureSeed();
    const loadedUsers = load<User[]>(LS_USERS, []);
    setUsers(loadedUsers);
    if (!currentUserId && loadedUsers.length > 0) {
      setCurrentUserId(loadedUsers[0].id);
    }
    setTasks(load<Task[]>(LS_TASKS, []));
    setOutbox(load<EmailLog[]>(LS_OUTBOX, []));
  }, []);


  useEffect(() => save(LS_USERS, users), [users]);
  useEffect(() => {
    if (currentUserId) {
      save(LS_CURRENT, currentUserId);
    }
  }, [currentUserId]);
  useEffect(() => save(LS_TASKS, tasks), [tasks]);
  useEffect(() => save(LS_OUTBOX, outbox), [outbox]);

  // Reminder engine
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setTasks(prev => prev.map(t => {
        const due = combineDateTime(t.date, t.startTime).getTime();
        const minutesLeft = Math.round((due - now) / 60000);
        const fired = new Set(t.firedReminderMinutes || []);
        const pending = t.reminders.filter(m => minutesLeft === m && !fired.has(m));
        if (pending.length) {
          const recipients = taskRecipients(t, users);
          pending.forEach(m => {
            pushEmail(recipients, `Reminder: ${t.title} in ${m} min`,
              `Task \"${t.title}\" at ${t.startTime || '00:00'} on ${t.date}\\nType: ${TYPE_LABEL[t.type]}`,
              { taskId: t.id, reminderMinutes: m });
          });
          setOutbox(load<EmailLog[]>(LS_OUTBOX, []));
          return { ...t, firedReminderMinutes: [...fired, ...pending] };
        }
        return t;
      }));
    }, 30000);
    return () => clearInterval(timer);
  }, [users]);

  const tasksForSelected = useMemo(() => tasks.filter(t => t.date === selectedDate), [tasks, selectedDate]);
  const filtered = useMemo(() => {
    let all = tasksForSelected;
    if (filter === 'MY') all = all.filter(t => t.ownerId === currentUser.id || t.assigneeIds.includes(currentUser.id));
    if (filter === 'DELEGATED') all = all.filter(t => t.ownerId !== currentUser.id && t.assigneeIds.includes(currentUser.id));
    if (filter === 'MEETINGS') all = all.filter(t => t.type === 'MEETING');
    if (typeFilter) all = all.filter(t => t.type === typeFilter);
    return all;
  }, [tasksForSelected, filter, typeFilter, currentUser?.id]);

  const overdue = useMemo(() => tasks.filter(t => combineDateTime(t.date, t.startTime).getTime() < Date.now() && t.status !== 'COMPLETED' && t.status !== 'UNDER_REVIEW'), [tasks]);

  // --------------- CRUD ---------------
  function openCreate() {
    if (!currentUser) {
      alert("No user available. Please create a user first.");
      return;
    }
    setEditing({
      id: uid(), title: '', description: '',
      date: selectedDate, startTime: hhmm(new Date()), endTime: '',
      type: 'TASK', color: 'blue', status: 'NO_ACTION',
      ownerId: currentUser.id, assigneeIds: [], reminders: [], recurrence: { pattern: 'NONE' },
      createdAt: Date.now(), updatedAt: Date.now()
    }); setModalOpen(true);
  }
  function openEdit(t: Task) { setEditing({ ...t }); setModalOpen(true); }
  function upsertTask(draft: Task) {
    setTasks(prev => {
      const exists = prev.some(t => t.id === draft.id);
      const next = exists ? prev.map(t => t.id === draft.id ? { ...draft, updatedAt: Date.now() } : t) : [{ ...draft }, ...prev];
      if (!exists && draft.assigneeIds.length) {
        pushEmail(taskRecipients(draft, users), `New ${TYPE_LABEL[draft.type]} assigned: ${draft.title}`,
          `${users.find(u => u.id === draft.ownerId)?.name || 'Owner'} assigned a ${TYPE_LABEL[draft.type]} on ${draft.date} at ${draft.startTime || '00:00'}.`,
          { taskId: draft.id, event: 'new_assignment' });
        setOutbox(load<EmailLog[]>(LS_OUTBOX, []));
      } else if (exists) {
        pushEmail(taskRecipients(draft, users), `Updated: ${draft.title}`, `Task updated by ${users.find(u => u.id === draft.ownerId)?.name || 'Owner'}.`, { taskId: draft.id, event: 'updated' });
        setOutbox(load<EmailLog[]>(LS_OUTBOX, []));
      }
      return next;
    });
    setModalOpen(false);
  }
  function deleteTask(id: ID) { setTasks(prev => prev.filter(t => t.id !== id)); }

  // --------------- Status ---------------
  function canEdit(t: Task) { return t.ownerId === currentUser.id; }
  function canComplete(t: Task) { return t.ownerId === currentUser.id && (t.status === 'DONE' || t.status === 'UNDER_REVIEW'); }
  function setStatus(t: Task, status: TaskStatus) {
    setTasks(prev => prev.map(x => x.id === t.id ? { ...x, status, updatedAt: Date.now() } : x));
  }
  function assigneeMarkDone(t: Task) {
    if (t.ownerId === currentUser.id) { // personal
      setTasks(prev => prev.map(x => x.id === t.id ? { ...x, status: 'COMPLETED', updatedAt: Date.now() } : x));
      // recurrence
      const next = nextOccurrence(t);
      if (next) {
        const copy: Task = { ...t, id: uid(), date: next, status: 'NO_ACTION', createdAt: Date.now(), updatedAt: Date.now(), firedReminderMinutes: [] };
        setTasks(prev => [copy, ...prev]);
      }
      return;
    }
    // delegated: assignee marks done => UNDER_REVIEW + email owner
    const updated = { ...t, status: 'UNDER_REVIEW' as TaskStatus, updatedAt: Date.now() };
    setTasks(prev => prev.map(x => x.id === t.id ? updated : x));
    const ownerEmail = users.find(u => u.id === t.ownerId)?.email || '';
    pushEmail([ownerEmail], `Task under review: ${t.title}`, `Assignee marked \"Done\". Please review and complete.`, { taskId: t.id, event: 'under_review' });
    setOutbox(load<EmailLog[]>(LS_OUTBOX, []));
  }
  function ownerApprove(t: Task) {
    setTasks(prev => prev.map(x => x.id === t.id ? { ...x, status: 'COMPLETED', updatedAt: Date.now() } : x));
    const next = nextOccurrence(t);
    if (next) {
      const copy: Task = { ...t, id: uid(), date: next, status: 'NO_ACTION', createdAt: Date.now(), updatedAt: Date.now(), firedReminderMinutes: [] };
      setTasks(prev => [copy, ...prev]);
    }
  }

  function taskRecipients(t: Task, users: User[]): string[] {
    const set = new Set<string>();
    const owner = users.find(u => u.id === t.ownerId); if (owner?.email) set.add(owner.email);
    t.assigneeIds.forEach(aid => { const a = users.find(u => u.id === aid); if (a?.email) set.add(a.email); });
    return [...set];
  }

  // --------------- UI bits ---------------
  function DayHeader() {
    const d = new Date(selectedDate + 'T00:00:00');
    const prev = () => setSelectedDate(ymd(addDays(d, -1)));
    const today = () => setSelectedDate(ymd(new Date()));
    const next = () => setSelectedDate(ymd(addDays(d, 1)));
    const count = filtered.length;
    return (
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700" onClick={today}>Today</button>
          <div className="flex items-center gap-1">
            <button className="px-2 py-1 rounded bg-slate-800 border border-slate-700" onClick={prev}>‹</button>
            <button className="px-2 py-1 rounded bg-slate-800 border border-slate-700" onClick={next}>›</button>
          </div>
          <div className="text-slate-200 font-medium ml-2">{d.toLocaleDateString()}</div>
          <div className="ml-2 text-slate-400 text-sm">{count} scheduled</div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setView('DAY')} className={cn("px-3 py-1.5 rounded-lg border", view === 'DAY' ? "bg-blue-600/20 border-blue-500 text-blue-300" : "bg-slate-800 border-slate-700 text-slate-300")}>Day</button>
          <button onClick={() => setView('LIST')} className={cn("px-3 py-1.5 rounded-lg border", view === 'LIST' ? "bg-blue-600/20 border-blue-500 text-blue-300" : "bg-slate-800 border-slate-700 text-slate-300")}>List</button>
          <button onClick={() => setShowOutbox(v => !v)} className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300">Outbox</button>
          <button onClick={() => setShowUsers(v => !v)} className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300">Users</button>
          <button onClick={openCreate} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white">+ Add</button>
        </div>
      </div>
    );
  }

  function FilterBar() {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {([['ALL', 'All'], ['MY', 'My Tasks'], ['DELEGATED', 'Delegated'], ['MEETINGS', 'Meetings']] as const).map(([k, label]) => (
          <button key={k} onClick={() => setFilter(k as any)} className={cn("px-3 py-1.5 rounded-full text-sm border", filter === k ? "bg-slate-100 text-slate-900 border-slate-100" : "bg-slate-800 border-slate-700 text-slate-300")}>{label}</button>
        ))}
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as any)} className="ml-auto px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200">
          <option value="">All types</option>
          <option value="TASK">Task</option>
          <option value="MEETING">Meeting</option>
          <option value="WEEK_OFF">Week-off</option>
        </select>
        <select value={currentUser?.id} onChange={(e) => setCurrentUserId(e.target.value)} className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200">
          {users.map(u => (<option key={u.id} value={u.id}>{u.name}</option>))}
        </select>
      </div>
    )
  }

  function TaskCard({ t }: { t: Task }) {
    const owner = users.find(u => u.id === t.ownerId);
    const incoming = t.ownerId !== currentUser.id && t.assigneeIds.includes(currentUser.id);
    const outgoing = t.ownerId === currentUser.id;
    const overdue = combineDateTime(t.date, t.startTime).getTime() < Date.now() && t.status !== 'COMPLETED' && t.status !== 'UNDER_REVIEW';
    return (
      <div className={cn("p-3 rounded-xl border text-slate-200", COLORS[t.color], overdue && "ring-1 ring-red-500/50")}>
        <div className="flex items-center gap-2">
          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-900/60 border border-slate-700">{TYPE_LABEL[t.type]}</span>
          {incoming && <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/30">Incoming</span>}
          {outgoing && <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">Outgoing</span>}
          <span className={cn("ml-auto text-xs px-2 py-0.5 rounded-full border", t.status === 'COMPLETED' ? "bg-emerald-500/20 border-emerald-400/30 text-emerald-200" : "bg-slate-900/60 border-slate-700")}>{STATUS_LABEL[t.status]}</span>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <div className="font-semibold">{t.title}</div>
          <div className="text-xs text-slate-400">({t.startTime || '00:00'}{t.endTime ? (' - ' + t.endTime) : ''})</div>
        </div>
        {t.description && <div className="text-sm text-slate-300 mt-1">{t.description}</div>}
        <div className="text-xs text-slate-400 mt-2">Owner: {owner?.name}</div>
        <div className="mt-3 flex flex-wrap gap-2">
          {canEdit(t) && <button onClick={() => openEdit(t)} className="px-2 py-1 text-xs rounded bg-slate-800 border border-slate-700">Edit</button>}
          {canEdit(t) && <button onClick={() => deleteTask(t.id)} className="px-2 py-1 text-xs rounded bg-red-600/80 text-white">Delete</button>}
          {t.ownerId !== currentUser.id && t.assigneeIds.includes(currentUser.id) && t.status !== 'UNDER_REVIEW' && t.status !== 'COMPLETED' && (
            <button onClick={() => assigneeMarkDone(t)} className="px-2 py-1 text-xs rounded bg-blue-600 text-white">Mark Done</button>
          )}
          {canComplete(t) && <button onClick={() => ownerApprove(t)} className="px-2 py-1 text-xs rounded bg-emerald-600 text-white">Approve & Complete</button>}
          {t.status === 'NO_ACTION' && (t.ownerId === currentUser.id || t.assigneeIds.includes(currentUser.id)) && (
            <button onClick={() => setStatus(t, 'ACCEPTED')} className="px-2 py-1 text-xs rounded bg-slate-800 border border-slate-700">Accept</button>
          )}
          {t.status === 'ACCEPTED' && (t.ownerId === currentUser.id || t.assigneeIds.includes(currentUser.id)) && (
            <button onClick={() => setStatus(t, 'IN_PROGRESS')} className="px-2 py-1 text-xs rounded bg-slate-800 border border-slate-700">Start</button>
          )}
          {t.ownerId === currentUser.id && t.status === 'IN_PROGRESS' && <button onClick={() => setStatus(t, 'DONE')} className="px-2 py-1 text-xs rounded bg-slate-800 border border-slate-700">Done</button>}
        </div>
      </div>
    )
  }

  function DayView() {
    const hours = Array.from({ length: 24 }, (_, i) => i);
    const bucket: Record<number, Task[]> = {};
    filtered.forEach(t => {
      const h = Number((t.startTime || '00:00').slice(0, 2));
      bucket[h] = bucket[h] || []; bucket[h].push(t);
    });
    return (
      <div className="mt-4 space-y-3">
        {hours.map(h => (
          <div key={h} className="border border-slate-800 rounded-xl p-3">
            <div className="text-xs text-slate-400">{String(h).padStart(2, '0')}:00</div>
            <div className="mt-2 grid gap-2 md:grid-cols-2 lg:grid-cols-3">{(bucket[h] || []).map(t => (<TaskCard key={t.id} t={t} />))}</div>
          </div>
        ))}
      </div>
    )
  }

  function ListView() {
    return (
      <div className="mt-4 grid gap-3">
        {filtered.map(t => (<TaskCard key={t.id} t={t} />))}
      </div>
    )
  }

  function OverdueList() {
    if (!overdue.length) return null;
    return (
      <div className="mt-6">
        <div className="text-sm font-semibold text-red-300 mb-2">Overdue</div>
        <div className="grid gap-3">{overdue.map(t => (<TaskCard key={t.id} t={t} />))}</div>
      </div>
    )
  }

  function Outbox() {
    return (
      <div className="mt-6">
        <div className="text-sm font-semibold text-slate-200 mb-2">Email Outbox (simulated)</div>
        <div className="grid gap-3">
          {outbox.length === 0 && <div className="text-slate-400 text-sm">No emails yet</div>}
          {outbox.map(m => (
            <div key={m.id} className="p-3 rounded-xl border border-slate-800 bg-slate-900 text-slate-200">
              <div className="text-xs text-slate-400">{new Date(m.ts).toLocaleString()}</div>
              <div className="font-medium">{m.subject}</div>
              <div className="text-sm whitespace-pre-wrap">{m.body}</div>
              <div className="text-xs text-slate-400 mt-1">To: {m.to.join(', ')}</div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  function UsersPanel() {
    const nameRef = useRef<HTMLInputElement>(null);
    const emailRef = useRef<HTMLInputElement>(null);
    const addUser = () => {
      const name = nameRef.current!.value.trim();
      const email = emailRef.current!.value.trim();
      if (!name || !email) return;
      const u: User = { id: uid(), name, email };
      setUsers(prev => [...prev, u]);
      nameRef.current!.value = ''; emailRef.current!.value = '';
    };
    return (
      <div className="mt-6">
        <div className="text-sm font-semibold text-slate-200 mb-2">Users</div>
        <div className="grid gap-2">
          {users.map(u => (
            <div key={u.id} className="flex items-center justify-between p-2 rounded border border-slate-800">
              <div className="text-slate-200">{u.name} <span className="text-slate-400 text-xs">({u.email})</span></div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <input ref={nameRef} placeholder="Name" className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 w-40" />
          <input ref={emailRef} placeholder="Email" className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 w-60" />
          <button onClick={addUser} className="px-3 py-2 rounded-lg bg-blue-600 text-white">Add</button>
        </div>
      </div>
    )
  }

  function TaskModal() {
    const [draft, setDraft] = useState<Task>(editing!);
    const [assigneeInput, setAssigneeInput] = useState('');
    useEffect(() => setDraft(editing!), [editing]);
    if (!modalOpen || !editing) return null;

    const toggleAssignee = (id: ID) => {
      setDraft(d => {
        const s = new Set(d.assigneeIds);
        s.has(id) ? s.delete(id) : s.add(id);
        return { ...d, assigneeIds: [...s] };
      });
    };

    const saveDraft = () => {
      if (!draft.title.trim()) { alert('Title required'); return; }
      upsertTask({ ...draft });
    };
    const isOwner = draft.ownerId === currentUser.id;

    return (
      <div className="modal">
        <div className="modal-backdrop" onClick={() => setModalOpen(false)} />
        <div className="modal-card" style={{zIndex: 50}}>
          <div className="p-4 border-b border-slate-800 flex items-center justify-between">
            <div className="font-semibold">{editing && tasks.some(t => t.id === editing!.id) ? 'Edit Task' : 'Create Task'}</div>
            <button onClick={() => setModalOpen(false)} className="px-2 py-1 rounded bg-slate-800 border border-slate-700">✕</button>
          </div>
          <div className="p-4 grid gap-3">
            <div className="grid md:grid-cols-2 gap-3">
              <div className="grid gap-1">
                <label className="text-xs text-slate-400">Title</label>
                <input value={draft.title} onChange={e => setDraft(d => ({ ...d, title: e.target.value }))} className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200" />
              </div>
              <div className="grid gap-1">
                <label className="text-xs text-slate-400">Type</label>
                <select value={draft.type} onChange={e => setDraft(d => ({ ...d, type: e.target.value as TaskType }))} className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200">
                  <option value="TASK">Task</option>
                  <option value="MEETING">Meeting</option>
                  <option value="WEEK_OFF">Week-off</option>
                </select>
              </div>
            </div>
            <div className="grid md:grid-cols-3 gap-3">
              <div className="grid gap-1">
                <label className="text-xs text-slate-400">Date</label>
                <input type="date" value={draft.date} onChange={e => setDraft(d => ({ ...d, date: e.target.value }))} className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200" />
              </div>
              <div className="grid gap-1">
                <label className="text-xs text-slate-400">Start Time</label>
                <input type="time" value={draft.startTime || ''} onChange={e => setDraft(d => ({ ...d, startTime: e.target.value }))} className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200" />
              </div>
              <div className="grid gap-1">
                <label className="text-xs text-slate-400">End Time</label>
                <input type="time" value={draft.endTime || ''} onChange={e => setDraft(d => ({ ...d, endTime: e.target.value }))} className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200" />
              </div>
            </div>
            <div className="grid gap-1">
              <label className="text-xs text-slate-400">Description</label>
              <textarea value={draft.description || ''} onChange={e => setDraft(d => ({ ...d, description: e.target.value }))} className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 min-h-[80px]" />
            </div>
            <div className="grid md:grid-cols-2 gap-3">
              <div className="grid gap-1">
                <label className="text-xs text-slate-400">Color</label>
                <select value={draft.color} onChange={e => setDraft(d => ({ ...d, color: e.target.value as ColorKey }))} className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200">
                  <option value="red">Red</option>
                  <option value="green">Green</option>
                  <option value="blue">Blue</option>
                  <option value="yellow">Yellow</option>
                </select>
              </div>
              <div className="grid gap-1">
                <label className="text-xs text-slate-400">Recurrence</label>
                <select value={draft.recurrence?.pattern || 'NONE'} onChange={e => setDraft(d => ({ ...d, recurrence: { pattern: e.target.value as RecurrencePattern } }))} className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200">
                  <option value="NONE">None</option>
                  <option value="DAILY">Daily</option>
                  <option value="WEEKDAYS">Weekdays</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="YEARLY">Yearly</option>
                </select>
              </div>
            </div>
            <div className="grid gap-1">
              <label className="text-xs text-slate-400">Assignees (multi-select)</label>
              <div className="flex flex-wrap gap-2">
                {users.map(u => {
                  const selected = draft.assigneeIds.includes(u.id);
                  return <button key={u.id} type="button" onClick={() => toggleAssignee(u.id)} className={cn("px-3 py-1.5 rounded-full text-sm border", selected ? "bg-blue-600 text-white border-blue-500" : "bg-slate-800 text-slate-200 border-slate-700")}>{u.name}</button>
                })}
              </div>
              {draft.type === 'MEETING' && draft.assigneeIds.length === 0 && <div className="text-xs text-amber-400">Tip: add participants via assignees.</div>}
            </div>
            <div className="grid gap-1">
              <label className="text-xs text-slate-400">Reminders</label>
              <div className="flex flex-wrap gap-2">
                {REMINDER_OPTIONS.map(m => {
                  const on = draft.reminders.includes(m);
                  return <button key={m} onClick={() => setDraft(d => ({ ...d, reminders: on ? d.reminders.filter(x => x !== m) : [...d.reminders, m] }))} className={cn("px-2 py-1 text-xs rounded border", on ? "bg-emerald-600/30 text-emerald-200 border-emerald-500/40" : "bg-slate-800 border-slate-700 text-slate-300")}>{m}m</button>
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setModalOpen(false)} className="px-3 py-2 rounded-lg bg-slate-800 border border-slate-700">Cancel</button>
              <button onClick={saveDraft} className="px-3 py-2 rounded-lg bg-blue-600 text-white">Save</button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 text-slate-100">
      <div className="max-w-6xl mx-auto p-4 sm:p-6">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/reference.png" className="hidden sm:block w-8 h-8 rounded-lg border border-slate-700" alt="ref" />
            <div>
              <div className="text-xl font-bold">Task Manager</div>
              {/* <div className="text-xs text-slate-400">LocalStorage backend – deployable to Vercel/Netlify</div> */}
            </div>
          </div>
          <div className="text-right">
            <div className="text-sm">{currentUser?.name}</div>
            <div className="text-xs text-slate-400">{currentUser?.email}</div>
          </div>
        </header>

        <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <DayHeader />
          <FilterBar />
          {view === 'DAY' ? <DayView /> : <ListView />}
          <OverdueList />
          {showOutbox && <Outbox />}
          {showUsers && <UsersPanel />}
        </div>
      </div>
      <TaskModal />
    </div>
  )
}
