"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CloseCharts from "./CloseCharts";
import BrandMark from "./BrandMark";
import { BRAND } from "@/lib/brand";
import ImportSheet from "./ImportSheet";
import TaskForm, { peopleList } from "./TaskForm";
import ChangePassword from "./ChangePassword";
import {
  PRIORITY_LABEL,
  PRIORITY_RANK,
  STATUS_LABEL,
  accessTo,
  cap,
  diffDays,
  firstName,
  niceDate,
  ownerNames,
  sheetDate,
  stateOf,
  type Me,
  type Member,
  type Priority,
  type Status,
  type Task,
} from "./types";

type Tab = "mine" | "pending" | "overdue" | "done" | "all";

function flag(t: Task, today: string): { text: string; cls: string } {
  if (t.status === "done") return { text: t.completed_at ? `Done ${niceDate(t.completed_at.slice(0, 10))}` : "Done", cls: "f-done" };
  if (!t.due_date) return { text: t.status === "blocked" ? "Stuck" : "No date", cls: t.status === "blocked" ? "f-stuck" : "f-nodate" };
  const d = diffDays(today, t.due_date);
  if (d < 0) return { text: `Overdue · ${-d}d`, cls: "f-overdue" };
  if (d === 0) return { text: "Due today", cls: "f-today" };
  if (t.status === "blocked") return { text: "Stuck", cls: "f-stuck" };
  if (d <= 2) return { text: `Due in ${d}d`, cls: "f-soon" };
  return { text: `On track · ${d}d`, cls: "f-ontrack" };
}

export default function Dashboard({ me, categories, closePeriod }: { me: Me; categories: string[]; closePeriod?: string }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [today, setToday] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(me.role === "admin" ? "pending" : "mine");
  const [owner, setOwner] = useState("");
  const [section, setSection] = useState("");
  const [priority, setPriority] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<Task | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tableRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/tasks", { cache: "no-store" });
      if (r.status === 401) return void (window.location.href = "/login");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setTasks(j.tasks);
      setToday(j.today);
      setError(null);
    } catch (e: any) {
      setError(e.message || "Couldn't load tasks. Check your connection and refresh.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    fetch("/api/members").then((r) => r.json()).then((j) => setMembers(j.members ?? [])).catch(() => {});
    const t = setInterval(() => document.visibilityState === "visible" && load(), 20000); // picks up Slack updates
    window.addEventListener("focus", load);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", load);
    };
  }, [load]);

  function showToast(text: string) {
    clearTimeout(toastTimer.current);
    setToast(text);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }

  async function setPriorityOf(t: Task, p: Priority) {
    setTasks((ts) => ts.map((x) => (x.id === t.id ? { ...x, priority: p } : x)));
    const r = await fetch(`/api/tasks/${t.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ priority: p }) });
    if (!r.ok) setError((await r.json()).error);
    else showToast(`#${t.id} ${t.title}: ${PRIORITY_LABEL[p]} priority`);
    load();
  }

  async function setStatus(t: Task, status: Status) {
    setTasks((ts) => ts.map((x) => (x.id === t.id ? { ...x, status, completed_at: status === "done" ? new Date().toISOString() : null } : x)));
    const r = await fetch(`/api/tasks/${t.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    if (!r.ok) setError((await r.json()).error);
    else showToast(`#${t.id} ${t.title}: ${STATUS_LABEL[status]}`);
    load();
  }

  const people = useMemo(() => peopleList(members, tasks), [members, tasks]);
  const ownerOptions = useMemo(() => [...new Set(tasks.flatMap((t) => ownerNames(t)))].sort(), [tasks]);
  const isOverdue = (t: Task) => stateOf(t, today) === "overdue";

  const base = tasks.filter(
    (t) =>
      (!owner || ownerNames(t).includes(owner)) &&
      (!section || t.category === section) &&
      (!priority || t.priority === priority) &&
      (!search || `${t.title} ${t.notes ?? ""} ${t.owner_name ?? ""} #${t.id}`.toLowerCase().includes(search.toLowerCase()))
  );
  const counts = {
    all: base.length,
    mine: base.filter((t) => t.status !== "done" && accessTo(me, t) !== null && accessTo(me, t) !== "all").length,
    pending: base.filter((t) => t.status !== "done").length,
    overdue: base.filter(isOverdue).length,
    done: base.filter((t) => t.status === "done").length,
  };
  const rows = base
    .filter((t) => (tab === "mine" ? t.status !== "done" && (accessTo(me, t) === "owner" || accessTo(me, t) === "reviewer") : tab === "all" ? true : tab === "pending" ? t.status !== "done" : tab === "overdue" ? isOverdue(t) : t.status === "done"))
    .sort(
      (a, b) =>
        categories.indexOf(a.category) - categories.indexOf(b.category) ||
        (a.status === "done" ? 1 : 0) - (b.status === "done" ? 1 : 0) ||
        (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
        a.id - b.id
    );
  const filtered = !!(owner || section || priority || search);

  function pick(kind: "owner" | "section", v: string) {
    if (kind === "owner") setOwner(v);
    else setSection(v);
    setTab("all");
    tableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function download() {
    const head = ["#", "Section", "Schedule / Task", "Owner", "Due Date", "Priority", "Status", "Completed On", "Days Left", "Flag", "Reviewer", "Remarks"];
    const lines = [...tasks]
      .sort((a, b) => categories.indexOf(a.category) - categories.indexOf(b.category) || a.id - b.id)
      .map((t) => [
        t.id,
        t.category,
        t.title,
        t.owner_name ?? "",
        sheetDate(t.due_date),
        PRIORITY_LABEL[t.priority],
        STATUS_LABEL[t.status],
        t.status === "done" ? sheetDate(t.completed_at) : "",
        t.status !== "done" && t.due_date ? (diffDays(today, t.due_date) === 0 ? "Today" : `${diffDays(today, t.due_date)} d`) : "",
        flag(t, today).text,
        t.reviewer_name ?? "",
        (t.notes ?? "").replace(/\n/g, " | "),
      ]);
    const csv = [head, ...lines].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `month-close-tracker-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Month-end close is worked in the following month: in December we close November.
  const prevMonth = (() => {
    const d = new Date(today + "T00:00:00Z");
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  })();
  const monthLabel = closePeriod || prevMonth;

  return (
    <div className="page wide">
      <header className="top">
        <div className="logo">
          <BrandMark size={32} />
          <span className="brand-text">
            <b>{BRAND.company}</b>
            <span className="brand-sub">{BRAND.team} · {BRAND.product}</span>
          </span>
        </div>
        <div className="top-right">
          {me.role === "admin" && <a className="link" href="/team">Team</a>}
          {me.role === "admin" && <button className="link" onClick={() => setImporting(true)}>Import from Excel</button>}
          <button className="link" onClick={download} disabled={!tasks.length}>Download for Excel</button>
          <button className="avatar-me" title="Change password" onClick={() => setPwOpen(true)}>
            {firstName(me.name)}{me.role === "admin" ? " · Admin" : ""}
          </button>
          <form action="/api/auth/logout" method="post">
            <button className="link" type="submit">Sign out</button>
          </form>
        </div>
      </header>

      <div className="title-row">
        <div>
          <h1>{monthLabel} close</h1>
          <p className="muted">
            {new Date(today + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })} · updates from Slack appear here automatically
          </p>
        </div>
        <button className="btn primary add-btn" onClick={() => setForm("new")}>+ Add task</button>
      </div>

      {error && (
        <div className="alert" role="alert">
          {error}
          <button className="link" onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}

      {loading ? (
        <p className="empty">Loading…</p>
      ) : tasks.length === 0 ? (
        <div className="all-clear">
          <div className="big">📋</div>
          <h2>Start your month-end close</h2>
          <p>Add tasks one by one, or paste your whole checklist from Excel.</p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 16 }}>
            <button className="btn primary" onClick={() => setForm("new")}>+ Add task</button>
            <button className="btn" onClick={() => setImporting(true)}>Import from Excel</button>
          </div>
        </div>
      ) : (
        <>
          <CloseCharts tasks={tasks} today={today} sections={categories} onPickSection={(s) => pick("section", s)} onPickOwner={(o) => pick("owner", o)} />

          <section className="tracker-card" ref={tableRef} aria-label="Tracker">
            <div className="tracker-toolbar">
              <div className="tabs" role="tablist">
                {(["mine", "pending", "overdue", "done", "all"] as Tab[]).map((k) => (
                  <button key={k} role="tab" aria-selected={tab === k} className={`tab ${tab === k ? "on" : ""} tab-${k}`} onClick={() => setTab(k)}>
                    {k === "all" ? "All" : k === "mine" ? "My tasks" : cap(k)} <span className="n">{counts[k]}</span>
                  </button>
                ))}
              </div>
              <div className="tracker-filters">
                <select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Filter by owner">
                  <option value="">All owners</option>
                  {ownerOptions.map((o) => <option key={o}>{o}</option>)}
                </select>
                <select value={section} onChange={(e) => setSection(e.target.value)} aria-label="Filter by section">
                  <option value="">All sections</option>
                  {categories.map((c) => <option key={c}>{c}</option>)}
                </select>
                <select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filter by priority">
                  <option value="">All priorities</option>
                  <option value="high">High priority</option>
                  <option value="medium">Medium priority</option>
                  <option value="low">Low priority</option>
                </select>
                <input type="search" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search tasks" />
                {filtered && (
                  <button className="link" onClick={() => { setOwner(""); setSection(""); setPriority(""); setSearch(""); }}>Clear</button>
                )}
              </div>
            </div>

            {rows.length === 0 ? (
              <p className="empty">{tab === "overdue" ? "Nothing overdue. 🎉" : tab === "pending" ? "Nothing pending. 🎉" : "No tasks here."}</p>
            ) : (
              <div className="table-wrap">
                <table className="simple-table">
                  <thead>
                    <tr>
                      <th className="c-id">#</th>
                      <th>Task</th>
                      <th className="c-sec">Section</th>
                      <th className="c-owner">Owner</th>
                      <th className="c-due">Due date</th>
                      <th className="c-pri">Priority</th>
                      <th className="c-status">Status</th>
                      <th className="c-flag">Flag</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((t) => {
                      const fl = flag(t, today);
                      const access = accessTo(me, t);
                      const lockMsg = `Only ${t.owner_name ? ownerNames(t).join(", ") : "the owner"}${t.reviewer_name ? ` (or reviewer ${t.reviewer_name})` : ""} or an admin can update this`;
                      return (
                        <tr key={t.id} className={`${fl.cls === "f-overdue" ? "row-late" : ""} ${t.status === "done" ? "row-done" : ""}`}>
                          <td className="c-id">{t.id}</td>
                          <td>
                            <button className="task-link" onClick={() => setForm(t)}>{t.title}</button>
                            {t.notes && <div className="row-remark">💬 {t.notes.split("\n").pop()}</div>}
                          </td>
                          <td className="c-sec">{t.category}</td>
                          <td className="c-owner">{t.owner_name ? ownerNames(t).join(", ") : <span className="muted">No one</span>}</td>
                          <td className="c-due">{t.due_date ? sheetDate(t.due_date) : <span className="muted">—</span>}</td>
                          <td className="c-pri">
                            {access === "all" || access === "owner" ? (
                            <select className={`pri-pill p-${t.priority}`} value={t.priority} onChange={(e) => setPriorityOf(t, e.target.value as Priority)} aria-label={`Priority of ${t.title}`}>
                              <option value="high">High</option>
                              <option value="medium">Medium</option>
                              <option value="low">Low</option>
                            </select>
                            ) : (
                              <span className={`pri-pill static p-${t.priority}`} title={lockMsg}>{PRIORITY_LABEL[t.priority]}</span>
                            )}
                          </td>
                          <td className="c-status">
                            {access ? (
                            <select className={`status-pill s-${t.status}`} value={t.status} onChange={(e) => setStatus(t, e.target.value as Status)} aria-label={`Status of ${t.title}`}>
                              {(Object.keys(STATUS_LABEL) as Status[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                            </select>
                            ) : (
                              <span className={`status-pill static s-${t.status}`} title={lockMsg}>🔒 {STATUS_LABEL[t.status]}</span>
                            )}
                          </td>
                          <td className="c-flag"><span className={`flag ${fl.cls}`}>{fl.text}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <footer className="slack-tip">
        <b>In Slack:</b> <code>/task</code> adds a task · <code>/task done 12</code> marks #12 done · <code>/task mine</code> shows your list. A pending-tasks list is posted to the channel every morning.
      </footer>

      {form && (
        <TaskForm
          task={form === "new" ? null : form}
          me={me}
          people={people}
          categories={categories}
          defaultSection={section || categories[0]}
          today={today}
          onClose={() => setForm(null)}
          onSaved={(msg) => { setForm(null); load(); showToast(msg); }}
        />
      )}
      {pwOpen && <ChangePassword onClose={() => setPwOpen(false)} onDone={() => { setPwOpen(false); showToast("Password changed. Other devices were signed out."); }} />}
      {importing && <ImportSheet onClose={() => setImporting(false)} onDone={(msg) => { setImporting(false); load(); showToast(msg); }} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
