"use client";

import { useState } from "react";
import { PRIORITY_RANK, STATUS_LABEL, accessTo, diffDays, niceDate, ownerNames, type Me, type Status, type Task } from "./types";

const COLUMNS: Status[] = ["todo", "in_progress", "blocked", "done"];
const HINT: Record<Status, string> = {
  todo: "Nothing here yet",
  in_progress: "Drag a task here when you start it",
  blocked: "Waiting on someone? Drop it here",
  done: "Finished tasks land here",
};

function due(t: Task, today: string): { text: string; tone: "late" | "today" | "soon" | "" } {
  if (t.status === "done") return { text: t.completed_at ? `Done ${niceDate(t.completed_at.slice(0, 10))}` : "Done", tone: "" };
  if (!t.due_date) return { text: "No date", tone: "" };
  const d = diffDays(today, t.due_date);
  if (d < 0) return { text: `${-d}d overdue`, tone: "late" };
  if (d === 0) return { text: "Due today", tone: "today" };
  if (d <= 2) return { text: `Due ${niceDate(t.due_date)}`, tone: "soon" };
  return { text: niceDate(t.due_date), tone: "" };
}

const initials = (n: string) => n.slice(0, 1).toUpperCase();

export default function BoardView({
  tasks,
  today,
  me,
  onOpen,
  onMove,
  onDenied,
}: {
  tasks: Task[];
  today: string;
  me: Me;
  onOpen: (t: Task) => void;
  onMove: (t: Task, s: Status) => void;
  onDenied: (msg: string) => void;
}) {
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<Status | null>(null);
  const [showAllDone, setShowAllDone] = useState(false);
  const dragging = tasks.find((t) => t.id === dragId) ?? null;

  const sorted = (s: Status) =>
    tasks
      .filter((t) => t.status === s)
      .sort((a, b) =>
        s === "done"
          ? (b.completed_at ?? "").localeCompare(a.completed_at ?? "")
          : (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.id - b.id
      );

  function drop(s: Status) {
    setOver(null);
    const t = dragging;
    setDragId(null);
    if (!t || t.status === s) return;
    if (!accessTo(me, t)) return onDenied(`Only ${ownerNames(t).join(", ") || "the owner"} or an admin can move "${t.title}".`);
    onMove(t, s);
  }

  return (
    <div className="board" role="list">
      {COLUMNS.map((s) => {
        const items = sorted(s);
        const shown = s === "done" && !showAllDone ? items.slice(0, 8) : items;
        const late = items.filter((t) => t.status !== "done" && t.due_date && t.due_date < today).length;
        return (
          <section
            key={s}
            className={`col col-${s} ${over === s ? "drop" : ""}`}
            aria-label={`${STATUS_LABEL[s]}, ${items.length} tasks`}
            onDragOver={(e) => {
              if (!dragging) return;
              e.preventDefault();
              setOver(s);
            }}
            onDragLeave={() => setOver((o) => (o === s ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              drop(s);
            }}
          >
            <header className="col-head">
              <span className={`col-dot dot-${s}`} />
              <h2>{STATUS_LABEL[s]}</h2>
              <span className="col-count">{items.length}</span>
              {late > 0 && <span className="col-late">{late} overdue</span>}
            </header>
            <div className="col-body">
              {shown.map((t) => {
                const d = due(t, today);
                const editable = !!accessTo(me, t);
                const names = ownerNames(t);
                return (
                  <article
                    key={t.id}
                    role="listitem"
                    className={`card ${d.tone === "late" ? "card-late" : ""} ${dragId === t.id ? "dragging" : ""} ${editable ? "" : "locked"}`}
                    draggable={editable}
                    onDragStart={(e) => {
                      setDragId(t.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", String(t.id));
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setOver(null);
                    }}
                  >
                    <button className="card-open" onClick={() => onOpen(t)} aria-label={`Open ${t.title}`}>
                      <span className="card-top">
                        {t.entity && <span className="card-ent">{t.entity}</span>}
                        <span className="card-sec">{t.category}</span>
                        {t.priority === "high" && t.status !== "done" && <span className="card-pri">High</span>}
                        {!t.recurring && <span className="card-oneoff" title="Doesn't repeat next month">One-off</span>}
                        {!editable && (
                          <svg className="card-lock" viewBox="0 0 16 16" aria-label="View only">
                            <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" />
                            <path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7" />
                          </svg>
                        )}
                      </span>
                      <span className="card-title">{t.title}</span>
                      {t.notes && t.status !== "done" && <span className="card-note">{t.notes.split("\n").pop()}</span>}
                      <span className="card-foot">
                        <span className={`card-due ${d.tone}`}>{d.text}</span>
                        <span className="card-people" title={t.owner_name ?? "No owner"}>
                          {names.length ? names.slice(0, 3).map((n) => <span key={n} className="pp">{initials(n)}</span>) : <span className="pp none">?</span>}
                          <span className="pp-name">{names.length === 1 ? names[0] : names.length > 1 ? `${names.length} people` : "No owner"}</span>
                        </span>
                      </span>
                    </button>
                  </article>
                );
              })}
              {items.length === 0 && <p className="col-empty">{HINT[s]}</p>}
              {s === "done" && items.length > 8 && (
                <button className="link col-more" onClick={() => setShowAllDone((v) => !v)}>
                  {showAllDone ? "Show fewer" : `Show all ${items.length}`}
                </button>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
