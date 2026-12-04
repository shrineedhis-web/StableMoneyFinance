"use client";

import { useState } from "react";

type Person = { key: string; name: string };

export default function LoginForm({ slackEnabled, codeEnabled, company }: { slackEnabled: boolean; codeEnabled: boolean; company: string }) {
  const [code, setCode] = useState("");
  const [people, setPeople] = useState<Person[] | null>(null);
  const [person, setPerson] = useState("");
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function call(body: object) {
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/auth/code", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) {
      setErr(j.error ?? "Something went wrong, please try again.");
      return null;
    }
    return j;
  }

  async function check(e: React.FormEvent) {
    e.preventDefault();
    const j = await call({ step: "check", code });
    if (j) setPeople(j.people);
  }

  async function login(e: React.FormEvent) {
    e.preventDefault();
    const j = await call({ step: "login", code, person: person === "__other" ? "" : person, name: other });
    if (j) window.location.href = "/";
  }

  return (
    <div className="login-forms">
      {codeEnabled && !people && (
        <form onSubmit={check} className="login-form">
          <label className="field">
            <span>Team code</span>
            <input autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="Ask your finance lead" autoComplete="off" />
          </label>
          <button className="btn primary wide-btn" disabled={busy || !code.trim()}>{busy ? "Checking…" : "Continue"}</button>
        </form>
      )}

      {codeEnabled && people && (
        <form onSubmit={login} className="login-form">
          <label className="field">
            <span>Who are you?</span>
            <select autoFocus value={person} onChange={(e) => setPerson(e.target.value)}>
              <option value="">Choose your name</option>
              {people.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
              <option value="__other">I&apos;m not on the list…</option>
            </select>
          </label>
          {person === "__other" && (
            <label className="field">
              <span>Your name</span>
              <input autoFocus value={other} onChange={(e) => setOther(e.target.value)} placeholder="e.g. Priya Shah" />
            </label>
          )}
          <button className="btn primary wide-btn" disabled={busy || !person || (person === "__other" && other.trim().length < 2)}>
            {busy ? "Signing in…" : "Open the tracker"}
          </button>
          <button type="button" className="link" onClick={() => setPeople(null)}>← Back</button>
        </form>
      )}

      {err && <p className="login-error">{err}</p>}

      {slackEnabled && (
        <>
          {codeEnabled && <div className="or"><span>or</span></div>}
          <a className="btn-slack" href="/api/auth/slack">
            <svg width="18" height="18" viewBox="0 0 122.8 122.8" aria-hidden>
              <path fill="#e01e5a" d="M25.8 77.6a12.9 12.9 0 1 1-12.9-12.9h12.9zm6.5 0a12.9 12.9 0 0 1 25.8 0v32.3a12.9 12.9 0 1 1-25.8 0z" />
              <path fill="#36c5f0" d="M45.2 25.8a12.9 12.9 0 1 1 12.9-12.9v12.9zm0 6.5a12.9 12.9 0 0 1 0 25.8H12.9a12.9 12.9 0 0 1 0-25.8z" />
              <path fill="#2eb67d" d="M97 45.2a12.9 12.9 0 1 1 12.9 12.9H97zm-6.5 0a12.9 12.9 0 0 1-25.8 0V12.9a12.9 12.9 0 1 1 25.8 0z" />
              <path fill="#ecb22e" d="M77.6 97a12.9 12.9 0 1 1-12.9 12.9V97zm0-6.5a12.9 12.9 0 0 1 0-25.8h32.3a12.9 12.9 0 0 1 0 25.8z" />
            </svg>
            Sign in with Slack
          </a>
        </>
      )}

      {!codeEnabled && !slackEnabled && (
        <p className="login-error">Sign-in isn&apos;t set up yet. Add a TEAM_CODE in Vercel → Settings → Environment Variables, then redeploy.</p>
      )}
      <small className="muted">You&apos;ll stay signed in on this device for 90 days. {company} finance team only.</small>
    </div>
  );
}
