"use client";

import { useEffect, useState } from "react";
import { PRIORITY_LABEL, STATUS_LABEL, accessTo, addDays, type Me, type Member, type Priority, type Status, type Task } from "./types";

type HistoryItem = { id: number; actor: string; action: string; detail: string | null; created_at: string };
type Person = { key: string; id: string | null; name: string };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const ago = (ts: string) => {
  const s = (Date.now() - Date.parse(ts)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} days ago`;
};
const endOfMonth = (iso: string) => {
  const d = new Date(iso + "T00:00:00Z");
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
};

/** Everyone you can pick: Slack members plus names already used in the tracker (e.g. people not on Slack yet). */
export function peopleList(members: Member[], tasks: Task[]): Person[] {
  const out: Person[] = members.map((m) => ({ key: m.id, id: m.id, name: m.name }));
  const seen = new Set(out.map((p) => p.name.toLowerCase().split(/\s+/)[0]));
  for (const t of tasks)
    for (const n of [t.owner_name, t.reviewer_name]) {
      if (!n || /[\/,&+]/.test(n)) continue;
      const k = n.trim().toLowerCase().split(/\s+/)[0];
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ key: `name:${n.trim()}`, id: null, name: n.trim() });
      }
    }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

function PersonSelect({
  label,
  people,
  id,
  name,
  empty,
  disabled,
  onChange,
}: {
  disabled?: boolean;
  label: string;
  people: Person[];
  id: string;
  name: string;
  empty: string;
  onChange: (id: string, name: string) => void;
}) {
  const current = id ? people.find((p) => p.id === id)?.key ?? `id:${id}` : name ? people.find((p) => !p.id && p.name.toLowerCase() === name.toLowerCase())?.key ?? `raw:${name}` : "";
  return (
    <label className="field">
      <span>{label}</span>
      <select
        disabled={disabled}
        value={current}
        onChange={(e) => {
          const v = e.target.value;
          if (!v) return onChange("", "");
          if (v.startsWith("raw:") || v.startsWith("id:")) return;
          const p = people.find((x) => x.key === v)!;
          onChange(p.id ?? "", p.name);
        }}
      >
        <option value="">{empty}</option>
        {current.startsWith("raw:") && <option value={current}>{name}</option>}
        {current.startsWith("id:") && <option value={current}>{name}</option>}
        {people.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
      </select>
    </label>
  );
}

export default function TaskForm({
  task,
  me,
  people,
  entities = [],
  categories,
  defaultSection,
  period,
  today,
  onClose,
  onSaved,
}: {
  task: Task | null; // null = add a new task
  me: Me;
  people: Person[];
  entities?: string[];
  categories: string[];
  defaultSection: string;
  period?: string;
  today: string;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [f, setF] = useState({
    title: task?.title ?? "",
    category: task?.category ?? defaultSection,
    entity: task?.entity ?? "",
    owner_id: task ? task.owner_id ?? "" : me.slackId ?? "",
    owner_name: task ? task.owner_name ?? "" : me.name,
    due_date: task?.due_date ?? "",
    status: (task?.status ?? "todo") as Status,
    priority: (task?.priority ?? "medium") as Priority,
    recurring: task ? task.recurring : true,
    reviewer_id: task?.reviewer_id ?? "",
    reviewer_name: task?.reviewer_name ?? "",
    notes: task?.notes ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const access = task ? accessTo(me, task) : me.role === "admin" ? "all" : "owner";
  const isAdmin = me.role === "admin";
  const can = (field: string) =>
    access === "all" || (access === "owner" && field !== "owner") || (access === "reviewer" && (field === "status" || field === "notes"));
  const readOnly = access === null;

  useEffect(() => {
    if (task) fetch(`/api/tasks/${task.id}`).then((r) => r.json()).then((j) => setHistory(j.events ?? [])).catch(() => setHistory([]));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [task, onClose]);

  const quick = [
    { label: "Today", value: today },
    { label: "Tomorrow", value: addDays(today, 1) },
    { label: "In 1 week", value: addDays(today, 7) },
    { label: "Month end", value: endOfMonth(today) },
  ];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.title.trim()) return setErr("Please type the task.");
    setBusy(true);
    const full: Record<string, unknown> = {
      title: f.title,
      category: f.category,
      entity: f.entity.trim() || null,
      owner_id: f.owner_id || null,
      owner_name: f.owner_name || null,
      due_date: f.due_date || null,
      status: f.status,
      priority: f.priority,
      recurring: f.recurring,
      ...(task ? {} : { period }),
      reviewer_id: f.reviewer_id || null,
      reviewer_name: f.reviewer_name || null,
      notes: f.notes.trim() || null,
    };
    // only send what this person is allowed to change
    const fieldOf = (k: string) => (k.startsWith("owner") ? "owner" : k.startsWith("reviewer") ? "reviewer" : k);
    // period is only sent when creating
    const body = Object.fromEntries(Object.entries(full).filter(([k]) => can(fieldOf(k)) || (!task && fieldOf(k) !== "owner")));
    const r = await fetch(task ? `/api/tasks/${task.id}` : "/api/tasks", {
      method: task ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return setErr(j.error);
    onSaved(task ? "Saved" : `Added "${j.task.title}"`);
  }

  async function remove() {
    if (!task) return;
    await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
    onSaved(`Deleted "${task.title}"`);
  }

  const describe = (h: HistoryItem) => {
    const d = (h.detail ?? "").replace(/ \((web|slack)\)$/, "");
    const to = (d.split("→ ")[1] ?? d).replace("Doing", "In progress").replace("To do", "Not started").replace("Blocked", "Stuck");
    const via = h.detail?.endsWith("(slack)") || h.detail === "slack" ? " in Slack" : "";
    if (h.action === "created" && h.detail?.startsWith("repeat")) return `created it automatically (${h.detail})`;
    if (h.action === "created") return `added this task${h.detail === "slack" ? " in Slack" : h.detail === "import" ? " (import)" : ""}`;
    if (h.action === "status") return `set status to ${to}${via}`;
    if (h.action === "owner") return `gave it to ${to}${via}`;
    if (h.action === "reviewer") return `set reviewer to ${to}${via}`;
    if (h.action === "due_date") return `changed due date to ${to}${via}`;
    if (h.action === "notes") return `updated remarks${via}`;
    if (h.action === "recurring") return `${d.startsWith("repeats") ? "set it to repeat monthly" : "stopped it repeating"}${via}`;
    if (h.action === "entity") return `set entity to ${to}${via}`;
    if (h.action === "priority") return `set priority to ${cap(to)}${via}`;
    return `changed ${h.action.replace("_", " ")}${via}`;
  };

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="sheet" onSubmit={submit} aria-label={task ? `Edit task ${task.id}` : "Add a task"}>
        <div className="sheet-head">
          <b className="sheet-title">{task ? `Task #${task.id}` : "Add a task"}</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">×</button>
        </div>
        {err && <div className="alert">{err}</div>}
        {readOnly && (
          <div className="view-only">🔒 View only. {task?.owner_name ? `${task.owner_name}` : "The owner"}{task?.reviewer_name ? `, reviewer ${task.reviewer_name},` : ""} or an admin can update this task.</div>
        )}
        {access === "reviewer" && <div className="view-only">You're the reviewer: you can update the status and remarks.</div>}

        <label className="field">
          <span>Task</span>
          <input className="big" autoFocus={!task} disabled={!can("title")} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Bank recon/BRS" />
        </label>

        <div className="row2">
          <label className="field">
            <span>Section</span>
            <select disabled={!can("category")} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              {categories.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <PersonSelect label={isAdmin ? "Owner" : "Owner (admins can reassign)"} disabled={!isAdmin} people={people} id={f.owner_id} name={f.owner_name} empty="No one yet"
            onChange={(id, name) => setF({ ...f, owner_id: id, owner_name: name })} />
        </div>

        <div className="field">
          <span>Due date</span>
          <div className="date-row">
            <input type="date" disabled={!can("due_date")} value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} aria-label="Due date" />
            {quick.map((q) => (
              <button type="button" key={q.label} disabled={!can("due_date")} className={f.due_date === q.value ? "qd on" : "qd"} onClick={() => setF({ ...f, due_date: q.value })}>
                {q.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>Priority</span>
          <div className="segmented three">
            {(["high", "medium", "low"] as Priority[]).map((p) => (
              <button type="button" key={p} disabled={!can("priority")} className={`seg pri-${p} ${f.priority === p ? "on" : ""}`} onClick={() => setF({ ...f, priority: p })}>
                {PRIORITY_LABEL[p]}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>Status</span>
          <div className="segmented">
            {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
              <button type="button" key={s} disabled={!can("status")} className={`seg seg-${s} ${f.status === s ? "on" : ""}`} onClick={() => setF({ ...f, status: s })}>
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
        </div>

        <div className="row2">
          <PersonSelect label="Reviewer" disabled={!can("reviewer")} people={people} id={f.reviewer_id} name={f.reviewer_name} empty="No reviewer"
            onChange={(id, name) => setF({ ...f, reviewer_id: id, reviewer_name: name })} />
          <label className="field">
            <span>Entity</span>
            <input list="entity-options" disabled={!can("entity")} value={f.entity} onChange={(e) => setF({ ...f, entity: e.target.value })} placeholder="e.g. Alpha" />
            <datalist id="entity-options">
              {entities.map((x) => <option key={x} value={x} />)}
            </datalist>
          </label>
        </div>

        <label className="check-row">
          <input type="checkbox" disabled={!can("recurring")} checked={f.recurring} onChange={(e) => setF({ ...f, recurring: e.target.checked })} />
          <span>
            Repeats every month
            <small>Copied into next month&apos;s close with the same owner and due day.</small>
          </span>
        </label>

        <label className="field">
          <span>Remarks</span>
          <textarea rows={2} disabled={!can("notes")} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="e.g. Bank statements received, Ujjivan pending" />
        </label>

        {task && history && history.length > 0 && (
          <details className="more">
            <summary>History ({history.length})</summary>
            <ul className="history-list">
              {history.map((h) => (
                <li key={h.id}>
                  <b>{h.actor}</b> {describe(h)} <span className="muted">· {ago(h.created_at)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="sheet-actions">
          {task && isAdmin &&
            (confirmDelete ? (
              <span className="confirm">
                Delete?{" "}
                <button type="button" className="link danger" onClick={remove}>Yes, delete</button>{" "}
                <button type="button" className="link" onClick={() => setConfirmDelete(false)}>No</button>
              </span>
            ) : (
              <button type="button" className="link danger" onClick={() => setConfirmDelete(true)}>Delete</button>
            ))}
          <span style={{ flex: 1 }} />
          <button type="button" className="btn" onClick={onClose}>{readOnly ? "Close" : "Cancel"}</button>
          {!readOnly && <button className="btn primary" disabled={busy}>{busy ? "Saving…" : task ? "Save" : "Add task"}</button>}
        </div>
      </form>
    </div>
  );
}
