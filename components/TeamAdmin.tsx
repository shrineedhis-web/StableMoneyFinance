"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import BrandMark from "./BrandMark";
import { BRAND } from "@/lib/brand";
import { ownerNames, type Task } from "./types";

type Member = {
  id: number;
  name: string;
  email: string;
  role: "admin" | "member";
  slackId: string | null;
  status: "active" | "invited" | "inactive";
  lastLogin: string | null;
};

const when = (iso: string | null) => {
  if (!iso) return "Never";
  const d = (Date.now() - Date.parse(iso)) / 86400000;
  if (d < 1) return "Today";
  if (d < 2) return "Yesterday";
  return `${Math.floor(d)} days ago`;
};

export default function TeamAdmin({ meId }: { meId: number }) {
  const [team, setTeam] = useState<Member[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", email: "", role: "member" as "admin" | "member" });
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ name: string; url: string; reset?: boolean } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([fetch("/api/users").then((r) => r.json()), fetch("/api/tasks").then((r) => r.json())]);
    if (a.error) setErr(a.error);
    setTeam(a.team ?? []);
    setTasks(b.tasks ?? []);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const first = (n: string) => n.trim().split(/\s+/)[0].toLowerCase();
  const taskCount = (m: Member) => tasks.filter((t) => t.status !== "done" && ((m.slackId && t.owner_id === m.slackId) || ownerNames(t).some((n) => n.toLowerCase() === first(m.name)))).length;
  // names on the checklist that don't have an account yet
  const missing = useMemo(() => {
    const have = new Set(team.map((m) => first(m.name)));
    return [...new Set(tasks.flatMap((t) => ownerNames(t)))].filter((n) => !have.has(n.toLowerCase())).sort();
  }, [team, tasks]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return setErr(j.error);
    setLink({ name: form.name, url: j.inviteUrl });
    setCopied(false);
    setForm({ name: "", email: "", role: "member" });
    load();
  }

  async function update(m: Member, patch: object, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setErr(null);
    const r = await fetch(`/api/users/${m.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    const j = await r.json();
    if (!r.ok) return setErr(j.error);
    if (j.inviteUrl) {
      setLink({ name: m.name, url: j.inviteUrl, reset: true });
      setCopied(false);
    }
    load();
  }

  const message = link
    ? `Hi ${link.name.split(" ")[0]}, here's your link to ${link.reset ? "reset your password for" : "set up your account on"} the ${BRAND.company} ${BRAND.team} close tracker: ${link.url}  (it works once and expires in 7 days)`
    : "";

  return (
    <div className="page">
      <header className="top">
        <a className="logo" href="/" style={{ textDecoration: "none", color: "inherit" }}>
          <BrandMark size={32} />
          <span className="brand-text">
            <b>{BRAND.company}</b>
            <span className="brand-sub">{BRAND.team} · {BRAND.product}</span>
          </span>
        </a>
        <div className="top-right">
          <a className="link" href="/">← Back to tracker</a>
        </div>
      </header>

      <div className="title-row">
        <div>
          <h1>Team</h1>
          <p className="muted">Only people listed here can sign in. Members can update their own tasks; admins can do everything.</p>
        </div>
      </div>

      {err && <div className="alert">{err}<button className="link" onClick={() => setErr(null)}>Dismiss</button></div>}

      {link && (
        <div className="invite-box">
          <div>
            <b>Send this link to {link.name.split(" ")[0]}</b> on Slack or email. It works once and expires in 7 days.
          </div>
          <div className="invite-row">
            <input readOnly value={link.url} onFocus={(e) => e.target.select()} />
            <button
              className="btn primary"
              onClick={async () => {
                await navigator.clipboard.writeText(message).catch(() => {});
                setCopied(true);
              }}
            >
              {copied ? "Copied ✓" : "Copy message"}
            </button>
          </div>
          <button className="link" onClick={() => setLink(null)}>Done</button>
        </div>
      )}

      <section className="chart-card team-add">
        <h3>Add a person</h3>
        <form onSubmit={add} className="add-row">
          <label className="field">
            <span>Name</span>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Adarsh" />
          </label>
          <label className="field">
            <span>Work email</span>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="adarsh@company.com" />
          </label>
          <label className="field">
            <span>Access</span>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as "admin" | "member" })}>
              <option value="member">Member: updates own tasks</option>
              <option value="admin">Admin: full access</option>
            </select>
          </label>
          <button className="btn primary" disabled={busy || form.name.trim().length < 2 || !form.email.includes("@")}>{busy ? "Adding…" : "Add & get link"}</button>
        </form>
        {missing.length > 0 && (
          <p className="muted small" style={{ margin: "10px 0 0" }}>
            On the checklist but no account yet:{" "}
            {missing.map((n) => (
              <button key={n} className="chip-btn" onClick={() => setForm({ ...form, name: n })}>{n}</button>
            ))}
          </p>
        )}
        <p className="muted small" style={{ margin: "8px 0 0" }}>Use the same first name as on the checklist so their tasks link up automatically.</p>
      </section>

      <section className="tracker-card">
        <div className="table-wrap">
          <table className="simple-table team-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Access</th>
                <th>Status</th>
                <th>Open tasks</th>
                <th>Last sign-in</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {team.map((m) => (
                <tr key={m.id} className={m.status === "inactive" ? "row-done" : ""}>
                  <td><b>{m.name}</b>{m.id === meId && <span className="muted"> (you)</span>}</td>
                  <td>{m.email}</td>
                  <td>
                    <select className="pri-pill" value={m.role} disabled={m.id === meId} onChange={(e) => update(m, { role: e.target.value }, e.target.value === "admin" ? `Give ${m.name} full admin access?` : undefined)}>
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  <td>
                    <span className={`flag ${m.status === "active" ? "f-ontrack" : m.status === "invited" ? "f-soon" : "f-done"}`}>
                      {m.status === "active" ? "Active" : m.status === "invited" ? "Invite sent" : "Removed"}
                    </span>
                  </td>
                  <td>{taskCount(m)}</td>
                  <td className="muted">{when(m.lastLogin)}</td>
                  <td className="team-actions">
                    {m.status !== "inactive" && (
                      <button className="link" onClick={() => update(m, { resetLink: true }, m.status === "invited" ? undefined : `Reset ${m.name}'s password? They'll be signed out and need the new link to sign in.`)}>
                        {m.status === "invited" ? "New invite link" : "Reset password"}
                      </button>
                    )}
                    {m.id !== meId &&
                      (m.status === "inactive" ? (
                        <button className="link" onClick={() => update(m, { active: true })}>Restore</button>
                      ) : (
                        <button className="link danger" onClick={() => update(m, { active: false }, `Remove ${m.name}'s access? They'll be signed out straight away. Their tasks stay on the tracker.`)}>Remove access</button>
                      ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
