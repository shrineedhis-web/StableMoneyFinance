"use client";

import { useState } from "react";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(j.error ?? "Couldn't sign in. Please try again.");
    window.location.href = "/";
  }

  return (
    <form onSubmit={submit} className="login-form">
      <label className="field">
        <span>Work email</span>
        <input type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required />
      </label>
      <label className="field">
        <span>Password</span>
        <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </label>
      {err && <p className="login-error">{err}</p>}
      <button className="btn primary wide-btn" disabled={busy || !email || !password}>{busy ? "Signing in…" : "Sign in"}</button>
      <small className="muted center">New here, or forgot your password? Ask your finance admin for a sign-in link.</small>
    </form>
  );
}

export function SetPasswordForm({ token, name, email }: { token: string; name: string; email: string }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const strongEnough = pw.length >= 8 && /[A-Za-z]/.test(pw) && /[0-9]/.test(pw);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw !== pw2) return setErr("The two passwords don't match.");
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/auth/invite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, password: pw }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(j.error ?? "Couldn't set your password. Please try again.");
    window.location.href = "/";
  }

  return (
    <form onSubmit={submit} className="login-form">
      <p className="welcome">
        Hi <b>{name.split(" ")[0]}</b>. Choose a password for <b>{email}</b>.
      </p>
      <input type="email" value={email} autoComplete="username" readOnly hidden />
      <label className="field">
        <span>New password</span>
        <input type="password" autoComplete="new-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} required />
        <small className={strongEnough ? "hint ok" : "hint"}>{strongEnough ? "✓ Good" : "At least 8 characters, with letters and a number"}</small>
      </label>
      <label className="field">
        <span>Type it again</span>
        <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
      </label>
      {err && <p className="login-error">{err}</p>}
      <button className="btn primary wide-btn" disabled={busy || !strongEnough || !pw2}>{busy ? "Saving…" : "Set password and sign in"}</button>
    </form>
  );
}
