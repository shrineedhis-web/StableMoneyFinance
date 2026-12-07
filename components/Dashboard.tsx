"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CloseCharts from "./CloseCharts";
import AppShell, { type View } from "./AppShell";
import BoardView from "./BoardView";
import CloseBar from "./CloseBar";
import ImportSheet from "./ImportSheet";
import TaskForm, { peopleList } from "./TaskForm";
import ChangePassword from "./ChangePassword";
import {
  PRIORITY_LABEL,
  PRIORITY_RANK,
  STATUS_LABEL,
  accessTo,
  periodLabel,
  shiftPeriod,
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

type Tab = "pending" | "overdue" | "done" | "all";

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

export default function Dashboard({ me, categories }: { me: Me; categories: string[] }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [today, setToday] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("pending");
  const [period, setPeriod] = useState<string>("");
  const [periods, setPeriods] = useState<string[]>([]);
  const periodRef = useRef("");
  const [starting, setStarting] = useState(false);
  const [view, setView] = useState<View>("board");
  const [scope, setScope] = useState<"all" | "mine">(me.role === "admin" ? "all" : "mine");
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("view");
    if (v === "board" || v === "list" || v === "overview") setView(v);
  }, []);
  const changeView = (v: View) => {
    setView(v);
    try {
      window.history.replaceState(null, "", v === "board" ? "/" : `/?view=${v}`);
    } catch {}
  };
  const [owner, setOwner] = useState("");
  const [section, setSection] = useState("");
  const [priority, setPriority] = useState("");
  const [entity, setEntity] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<Task | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/tasks${periodRef.current ? `?period=${periodRef.current}` : ""}`, { cache: "no-store" });
      if (r.status === 401) return void (window.location.href = "/login");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setTasks(j.tasks);
      setToday(j.today);
      setPeriods(j.periods ?? []);
      setPeriod(j.period);
      if (!periodRef.current) periodRef.current = j.period;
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
  const entityOptions = useMemo(() => [...new Set(tasks.map((t) => t.entity).filter(Boolean) as string[])].sort(), [tasks]);
  const ownerOptions = useMemo(() => [...new Set(tasks.flatMap((t) => ownerNames(t)))].sort(), [tasks]);
  const isOverdue = (t: Task) => stateOf(t, today) === "overdue";
  const myFirst = me.name.trim().split(/\s+/)[0].toLowerCase();
  const isMineByName = (t: Task) => ownerNames(t).some((n) => n.toLowerCase() === myFirst) || (!!me.slackId && t.owner_id === me.slackId);
  function scopedFn(t: Task) {
    return scope === "all" || accessTo(me, t) === "owner" || accessTo(me, t) === "reviewer" || (me.role === "admin" && isMineByName(t));
  }

  const base = tasks.filter(
    (t) =>
      (!owner || ownerNames(t).includes(owner)) &&
      (!section || t.category === section) &&
      (!priority || t.priority === priority) &&
      (!entity || t.entity === entity) &&
      (!search || `${t.title} ${t.notes ?? ""} ${t.owner_name ?? ""} ${t.entity ?? ""} #${t.id}`.toLowerCase().includes(search.toLowerCase()))
  );
  const sb = base.filter(scopedFn);
  const counts = {
    all: sb.length,
    pending: sb.filter((t) => t.status !== "done").length,
    overdue: sb.filter(isOverdue).length,
    done: sb.filter((t) => t.status === "done").length,
  };
  const rows = base
    .filter((t) => scopedFn(t))
    .filter((t) => (tab === "all" ? true : tab === "pending" ? t.status !== "done" : tab === "overdue" ? isOverdue(t) : t.status === "done"))
    .sort(
      (a, b) =>
        categories.indexOf(a.category) - categories.indexOf(b.category) ||
        (a.status === "done" ? 1 : 0) - (b.status === "done" ? 1 : 0) ||
        (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
        a.id - b.id
    );
  const filtered = !!(owner || section || priority || entity || search);

  function pick(kind: "owner" | "section", v: string) {
    if (kind === "owner") setOwner(v);
    else setSection(v);
    changeView("list");
    setTab("all");
  }

  function download() {
    const head = ["#", "Entity", "Section", "Schedule / Task", "Owner", "Due Date", "Priority", "Status", "Completed On", "Days Left", "Flag", "Reviewer", "Remarks"];
    const lines = [...tasks]
      .sort((a, b) => categories.indexOf(a.category) - categories.indexOf(b.category) || a.id - b.id)
      .map((t) => [
        t.id,
        t.entity ?? "",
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

  // A period is the month being closed ("2026-11"); the close is worked in the month after.
  const monthLabel = period ? periodLabel(period) : "";
  const latest = periods[0] ?? period;
  const nextPeriod = latest ? shiftPeriod(latest, 1) : "";
  function switchPeriod(p: string) {
    periodRef.current = p;
    setPeriod(p);
    setLoading(true);
    load();
  }
  async function startNext() {
    if (!window.confirm(`Start the ${periodLabel(nextPeriod)} close now? Every repeating task from ${periodLabel(latest)} will be copied with new due dates.`)) return;
    setStarting(true);
    const r = await fetch("/api/periods", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ period: nextPeriod }) });
    const j = await r.json();
    setStarting(false);
    if (!r.ok) return setError(j.error);
    showToast(`${periodLabel(nextPeriod)} close started: ${j.created} tasks created`);
    switchPeriod(nextPeriod);
  }

  const weekday = new Date(today + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const scoped = scopedFn;

  return (
    <AppShell
      view={view}
      onView={changeView}
      me={me}
      onAccount={() => setPwOpen(true)}
      extraNav={
        <>
          {me.role === "admin" && nextPeriod && (
            <button className="sb-link" onClick={startNext} disabled={starting}>
              {starting ? "Starting…" : `Start ${periodLabel(nextPeriod).split(" ")[0]} close`}
            </button>
          )}
          {me.role === "admin" && <button className="sb-link" onClick={() => setImporting(true)}>Import from Excel</button>}
          <button className="sb-link" onClick={download} disabled={!tasks.length}>Download for Excel</button>
          <button
            className="sb-link"
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
              window.location.href = "/login";
            }}
          >
            Sign out
          </button>
        </>
      }
    >
      <header className="topbar">
        <div className="tb-title">
          <h1 className="period-title">
            {periods.length > 1 ? (
              <label className="period-pick">
                <select value={period} onChange={(e) => switchPeriod(e.target.value)} aria-label="Close month">
                  {periods.map((p) => <option key={p} value={p}>{periodLabel(p)} close</option>)}
                </select>
                <span aria-hidden>{monthLabel} close</span>
                <svg viewBox="0 0 20 20" aria-hidden><path d="m5 8 5 5 5-5" /></svg>
              </label>
            ) : (
              <>{monthLabel} close</>
            )}
          </h1>
          <p>{weekday}. Slack updates appear here within seconds.</p>
        </div>
        <div className="tb-actions">
          <label className="search">
            <svg viewBox="0 0 20 20" aria-hidden><circle cx="9" cy="9" r="5.5" /><path d="m13.5 13.5 3.5 3.5" /></svg>
            <input type="search" placeholder="Search tasks" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search tasks" />
          </label>
          <button className="btn primary" onClick={() => setForm("new")}>New task</button>
        </div>
      </header>

      {error && (
        <div className="alert" role="alert">
          {error}
          <button className="link" onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}

      {loading ? (
        <p className="empty">Loading tasks…</p>
      ) : tasks.length === 0 ? (
        <div className="all-clear">
          <h2>Start the {monthLabel} close</h2>
          <p>Add tasks one at a time, or paste the whole checklist from Excel.</p>
          <div className="all-clear-actions">
            <button className="btn primary" onClick={() => setForm("new")}>New task</button>
            {me.role === "admin" && <button className="btn" onClick={() => setImporting(true)}>Import from Excel</button>}
          </div>
        </div>
      ) : (
        <>
          <CloseBar tasks={tasks} today={today} />

          {view !== "overview" && (
            <div className="filterbar">
              <div className="seg-toggle" role="tablist" aria-label="Whose tasks">
                <button role="tab" aria-selected={scope === "all"} className={scope === "all" ? "on" : ""} onClick={() => setScope("all")}>Everyone</button>
                <button role="tab" aria-selected={scope === "mine"} className={scope === "mine" ? "on" : ""} onClick={() => setScope("mine")}>My tasks</button>
              </div>
              <select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Filter by owner">
                <option value="">Any owner</option>
                {ownerOptions.map((o) => <option key={o}>{o}</option>)}
              </select>
              <select value={section} onChange={(e) => setSection(e.target.value)} aria-label="Filter by section">
                <option value="">Any section</option>
                {categories.map((c) => <option key={c}>{c}</option>)}
              </select>
              {entityOptions.length > 0 && (
                <select value={entity} onChange={(e) => setEntity(e.target.value)} aria-label="Filter by entity">
                  <option value="">Any entity</option>
                  {entityOptions.map((x) => <option key={x}>{x}</option>)}
                </select>
              )}
              <select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filter by priority">
                <option value="">Any priority</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              {(filtered || scope === "mine") && (
                <button className="link" onClick={() => { setOwner(""); setSection(""); setPriority(""); setEntity(""); setSearch(""); setScope("all"); }}>Clear filters</button>
              )}
            </div>
          )}

          {view === "board" && (
            <BoardView
              tasks={base.filter(scoped)}
              today={today}
              me={me}
              onOpen={(t) => setForm(t)}
              onMove={(t, s) => setStatus(t, s)}
              onDenied={(m) => showToast(m)}
            />
          )}

          {view === "overview" && (
            <CloseCharts tasks={tasks} today={today} sections={categories} onPickSection={(s) => pick("section", s)} onPickOwner={(o) => pick("owner", o)} />
          )}

          {view === "list" && (
            <section className="listcard" aria-label="Task list">
              <div className="list-tabs" role="tablist">
                {(["pending", "overdue", "done", "all"] as Tab[]).map((k) => (
                  <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
                    {k === "all" ? "All" : cap(k)} <span className="n">{counts[k]}</span>
                  </button>
                ))}
              </div>
              {rows.length === 0 ? (
                <p className="empty">{tab === "overdue" ? "Nothing overdue." : tab === "pending" ? "Nothing pending." : "No tasks match these filters."}</p>
              ) : (
                <div className="table-wrap">
                  <table className="simple-table">
                    <thead>
                      <tr>
                        <th className="c-id">#</th>
                        <th>Task</th>
                        <th className="c-ent">Entity</th>
                        <th className="c-sec">Section</th>
                        <th className="c-owner">Owner</th>
                        <th className="c-due">Due</th>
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
                              {t.notes && <div className="row-remark">{t.notes.split("\n").pop()}</div>}
                            </td>
                            <td className="c-ent">{t.entity ?? <span className="muted">None</span>}</td>
                            <td className="c-sec">{t.category}</td>
                            <td className="c-owner">{t.owner_name ? ownerNames(t).join(", ") : <span className="muted">No one</span>}</td>
                            <td className="c-due">{t.due_date ? sheetDate(t.due_date) : <span className="muted">None</span>}</td>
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
                                  {(Object.keys(STATUS_LABEL) as Status[]).map((st) => <option key={st} value={st}>{STATUS_LABEL[st]}</option>)}
                                </select>
                              ) : (
                                <span className={`status-pill static s-${t.status}`} title={lockMsg}>{STATUS_LABEL[t.status]}</span>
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
          )}
        </>
      )}

      {form && (
        <TaskForm
          task={form === "new" ? null : form}
          me={me}
          people={people}
          entities={entityOptions}
          categories={categories}
          defaultSection={section || categories[0]}
          period={period}
          today={today}
          onClose={() => setForm(null)}
          onSaved={(msg) => { setForm(null); load(); showToast(msg); }}
        />
      )}
      {pwOpen && <ChangePassword onClose={() => setPwOpen(false)} onDone={() => { setPwOpen(false); showToast("Password changed. Other devices were signed out."); }} />}
      {importing && <ImportSheet period={period} onClose={() => setImporting(false)} onDone={(msg) => { setImporting(false); load(); showToast(msg); }} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </AppShell>
  );
}
