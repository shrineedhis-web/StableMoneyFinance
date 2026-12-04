"use client";

import { useState } from "react";
import { STATUS_LABEL, niceDate, type Status } from "./types";

const statusLabel = (s: Status) => STATUS_LABEL[s];

// ---------- paste from Excel ----------
type Preview = {
  rows: { title: string; category: string; owner_name: string | null; reviewer_name: string | null; due_date: string | null; priority?: string; status: Status; notes: string | null }[];
  warnings: string[];
};

export default function ImportSheet({ onClose, onDone, period }: { onClose: () => void; onDone: (msg: string) => void; period?: string }) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function call(isPreview: boolean) {
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/tasks/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, preview: isPreview, period }) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return setErr(j.error);
    if (isPreview) return setPreview(j);
    onDone(`Imported ${j.created} tasks${j.skipped.length ? ` (${j.skipped.length} already here, skipped)` : ""}.`);
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet wide">
        <div className="sheet-head">
          <b>Import from Excel</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">×</button>
        </div>
        {!preview ? (
          <>
            <ol className="steps">
              <li>In your sheet, select the rows <b>including the header row</b> (Section, Schedule / Task, Owner, Due Date, Status…).</li>
              <li>Copy them (Ctrl+C or ⌘C) and paste below.</li>
            </ol>
            <textarea
              className="paste"
              autoFocus
              rows={9}
              placeholder={"#\tSection\tSchedule / Task\tOwner\tDue Date\tStatus\t…\n1\tBalance Sheet\tBank recon/BRS\tAdarsh\t03-Dec-26\tIn Progress\t…"}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            {err && <div className="alert">{err}</div>}
            <div className="sheet-actions">
              <span style={{ flex: 1 }} />
              <button className="btn" onClick={onClose}>Cancel</button>
              <button className="btn primary" disabled={!text.trim() || busy} onClick={() => call(true)}>{busy ? "Reading…" : "Next: check tasks"}</button>
            </div>
          </>
        ) : (
          <>
            <p className="muted" style={{ margin: 0 }}>Found <b>{preview.rows.length} tasks</b>. Check they look right, then import.</p>
            {preview.warnings.length > 0 && (
              <ul className="warnings">
                {preview.warnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            )}
            <div className="preview">
              <table>
                <thead>
                  <tr><th>Task</th><th>Section</th><th>Owner</th><th>Due</th><th>Priority</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {preview.rows.map((r, i) => (
                    <tr key={i}>
                      <td>{r.title}{r.notes && <div className="muted small">{r.notes}</div>}</td>
                      <td>{r.category}</td>
                      <td>{r.owner_name ?? "—"}</td>
                      <td>{r.due_date ? niceDate(r.due_date) : "—"}</td>
                      <td>{r.priority ? r.priority.charAt(0).toUpperCase() + r.priority.slice(1) : "Medium"}</td>
                      <td>{statusLabel(r.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {err && <div className="alert">{err}</div>}
            <div className="sheet-actions">
              <button className="link" onClick={() => setPreview(null)}>← Back</button>
              <span style={{ flex: 1 }} />
              <button className="btn" onClick={onClose}>Cancel</button>
              <button className="btn primary" disabled={busy} onClick={() => call(false)}>{busy ? "Importing…" : `Import ${preview.rows.length} tasks`}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

