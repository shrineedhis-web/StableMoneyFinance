"use client";

import { useState } from "react";

export default function ChangePassword({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/auth/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current, next }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(j.error ?? "Couldn't change your password.");
    onDone();
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="sheet narrow" onSubmit={submit}>
        <div className="sheet-head">
          <b className="sheet-title">Your account</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">×</button>
        </div>
        <label className="field">
          <span>Current password</span>
          <input type="password" autoComplete="current-password" autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label className="field">
          <span>New password</span>
          <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          <small className="hint">At least 8 characters, with letters and a number</small>
        </label>
        {err && <div className="alert">{err}</div>}
        <div className="sheet-actions">
          <button
            type="button"
            className="link"
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
              window.location.href = "/login";
            }}
          >
            Sign out
          </button>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy || !current || next.length < 8}>{busy ? "Saving…" : "Change password"}</button>
        </div>
      </form>
    </div>
  );
}
