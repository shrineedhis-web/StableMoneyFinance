"use client";

import { useMemo, useState } from "react";
import { STATE_COLOR, STATE_LABEL, STATE_ORDER, addDays, niceDate, ownerNames, stateOf, type State, type Task } from "./types";

type Tip = { x: number; y: number; html: React.ReactNode } | null;

function Legend({ states }: { states: State[] }) {
  return (
    <div className="legend" aria-hidden>
      {states.map((s) => (
        <span key={s} className="legend-item">
          <span className="swatch" style={{ background: STATE_COLOR[s] }} />
          {STATE_LABEL[s]}
        </span>
      ))}
    </div>
  );
}

function countStates(tasks: Task[], today: string) {
  const c: Record<State, number> = { done: 0, in_progress: 0, stuck: 0, overdue: 0, not_started: 0 };
  for (const t of tasks) c[stateOf(t, today)]++;
  return c;
}

/** One horizontal bar split into states, with a 2px surface gap between parts. */
function StackBar({
  label,
  tasks,
  today,
  max,
  onTip,
  onClick,
}: {
  label: string;
  tasks: Task[];
  today: string;
  max: number;
  onTip: (t: Tip) => void;
  onClick?: () => void;
}) {
  const c = countStates(tasks, today);
  const total = tasks.length;
  const done = c.done;
  return (
    <div className={onClick ? "hbar clickable" : "hbar"} onClick={onClick} role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined}
      onKeyDown={(e) => onClick && (e.key === "Enter" || e.key === " ") && onClick()}
      aria-label={`${label}: ${done} of ${total} done. ${STATE_ORDER.filter((s) => c[s]).map((s) => `${c[s]} ${STATE_LABEL[s].toLowerCase()}`).join(", ")}`}>
      <span className="hbar-label">{label}</span>
      <span className="hbar-track" style={{ width: `${(total / max) * 100}%` }}>
        {STATE_ORDER.map((s) =>
          c[s] ? (
            <span
              key={s}
              className="hbar-seg"
              style={{ flexGrow: c[s], background: STATE_COLOR[s] }}
              onMouseMove={(e) =>
                onTip({
                  x: e.clientX,
                  y: e.clientY,
                  html: (
                    <>
                      <b>{label}</b>
                      <br />
                      <span className="swatch" style={{ background: STATE_COLOR[s] }} /> {STATE_LABEL[s]}: {c[s]} of {total}
                    </>
                  ),
                })
              }
              onMouseLeave={() => onTip(null)}
            />
          ) : null
        )}
      </span>
      <span className="hbar-value">
        {done}/{total}
        {c.overdue ? <span className="hbar-late"> · {c.overdue} overdue</span> : null}
      </span>
    </div>
  );
}

/** Cumulative "due by this day" vs "done by this day" across the close period. */
function Timeline({ tasks, today, onTip }: { tasks: Task[]; today: string; onTip: (t: Tip) => void }) {
  const data = useMemo(() => {
    const dated = tasks.filter((t) => t.due_date);
    if (!dated.length) return null;
    const dues = dated.map((t) => t.due_date!).sort();
    const doneDates = tasks.filter((t) => t.status === "done" && t.completed_at).map((t) => t.completed_at!.slice(0, 10));
    let start = [dues[0], ...doneDates].sort()[0];
    let end = dues[dues.length - 1] > today ? dues[dues.length - 1] : today;
    start = addDays(start, -1);
    if (end <= start) end = addDays(start, 1);
    const days: string[] = [];
    for (let d = start; d <= end && days.length < 70; d = addDays(d, 1)) days.push(d);
    return days.map((d) => ({
      d,
      due: dues.filter((x) => x <= d).length,
      done: d <= today ? doneDates.filter((x) => x <= d).length : null,
    }));
  }, [tasks, today]);
  const [hover, setHover] = useState<number | null>(null);

  if (!data) return <p className="muted small">Add due dates to see the timeline.</p>;
  const W = 560, H = 210, L = 30, R = 64, T = 12, B = 26;
  const max = Math.max(1, tasks.length);
  const x = (i: number) => L + (i / Math.max(1, data.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const ti = data.findIndex((p) => p.d === today);
  const dueLine = data.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.due).toFixed(1)}`).join("");
  const donePts = data.map((p, i) => ({ i, v: p.done })).filter((p) => p.v !== null) as { i: number; v: number }[];
  const doneLine = donePts.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const ticks = [0, Math.round(max / 2), max];
  const lastDue = data[data.length - 1];
  const lastDone = donePts[donePts.length - 1];
  const step = Math.max(1, Math.ceil(data.length / 6));

  return (
    <div className="timeline">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Close timeline. ${lastDone ? `${lastDone.v} tasks done so far` : "Nothing done yet"}; ${ti >= 0 ? data[ti].due : lastDue.due} tasks were due by today; ${lastDue.due} due by ${niceDate(lastDue.d)}.`}
        onMouseLeave={() => {
          setHover(null);
          onTip(null);
        }}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          const i = Math.max(0, Math.min(data.length - 1, Math.round(((px - L) / (W - L - R)) * (data.length - 1))));
          setHover(i);
          const p = data[i];
          onTip({
            x: e.clientX,
            y: e.clientY,
            html: (
              <>
                <b>{niceDate(p.d)}{p.d === today ? " (today)" : ""}</b>
                <br />
                <span className="swatch line" style={{ background: "#257de0" }} /> Due by this day: {p.due}
                {p.done !== null && (
                  <>
                    <br />
                    <span className="swatch line" style={{ background: "#008a17" }} /> Done by this day: {p.done}
                  </>
                )}
              </>
            ),
          });
        }}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="grid" />
            <text x={L - 6} y={y(v) + 4} className="axis" textAnchor="end">{v}</text>
          </g>
        ))}
        {data.map((p, i) =>
          i % step === 0 || i === data.length - 1 ? (
            <text key={p.d} x={x(i)} y={H - 6} className="axis" textAnchor="middle">{niceDate(p.d)}</text>
          ) : null
        )}
        {ti >= 0 && (
          <g>
            <line x1={x(ti)} x2={x(ti)} y1={T} y2={H - B} className="today-line" />
            <text x={x(ti) + 4} y={T + 10} className="axis">Today</text>
          </g>
        )}
        <path d={dueLine} fill="none" stroke="#257de0" strokeWidth={2} strokeDasharray="5 4" strokeLinejoin="round" />
        {doneLine && <path d={doneLine} fill="none" stroke="#008a17" strokeWidth={2} strokeLinejoin="round" />}
        <text x={x(data.length - 1) + 6} y={y(lastDue.due) + 4} className="direct">Due {lastDue.due}</text>
        {lastDone && (
          <>
            <circle cx={x(lastDone.i)} cy={y(lastDone.v)} r={4} fill="#008a17" stroke="#fff" strokeWidth={2} />
            <text x={x(lastDone.i) + 7} y={y(lastDone.v) + 4} className="direct">Done {lastDone.v}</text>
          </>
        )}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="crosshair" />}
      </svg>
      <div className="legend" aria-hidden>
        <span className="legend-item"><span className="swatch line dashed" style={{ borderColor: "#257de0" }} />Due by this day</span>
        <span className="legend-item"><span className="swatch line" style={{ background: "#008a17" }} />Done by this day</span>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "late" | "soon" | "high" }) {
  return (
    <div className={`stat ${tone && value ? `stat-${tone}` : ""}`}>
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}

export default function CloseCharts({
  tasks,
  today,
  sections,
  onPickSection,
  onPickOwner,
}: {
  tasks: Task[];
  today: string;
  sections: string[];
  onPickSection: (s: string) => void;
  onPickOwner: (o: string) => void;
}) {
  const [tip, setTip] = useState<Tip>(null);
  const c = countStates(tasks, today);
  const total = tasks.length;
  const pct = total ? Math.round((c.done / total) * 100) : 0;
  const pending = total - c.done;

  const bySection = sections.map((s) => ({ name: s, tasks: tasks.filter((t) => t.category === s) })).filter((s) => s.tasks.length);
  const owners = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of tasks) for (const n of ownerNames(t).length ? ownerNames(t) : ["No owner"]) m.set(n, [...(m.get(n) ?? []), t]);
    return [...m.entries()]
      .map(([name, ts]) => ({ name, tasks: ts }))
      .sort((a, b) => b.tasks.length - a.tasks.length);
  }, [tasks]);
  const maxSection = Math.max(1, ...bySection.map((s) => s.tasks.length));
  const maxOwner = Math.max(1, ...owners.map((o) => o.tasks.length));

  return (
    <section className="charts" aria-label="Month close charts">
      <div className="chart-card hero-card">
        <h3>Close progress</h3>
        <div className="hero">
          <span className="hero-num">{pct}%</span>
          <span className="hero-sub">
            {c.done} of {total} tasks done · <b>{pending} pending</b>
          </span>
        </div>
        <div className="segbar" role="img" aria-label={STATE_ORDER.filter((s) => c[s]).map((s) => `${STATE_LABEL[s]} ${c[s]}`).join(", ")}>
          {STATE_ORDER.map((s) =>
            c[s] ? (
              <span
                key={s}
                className={`segbar-part ${s === "not_started" ? "light" : ""}`}
                style={{ flexGrow: c[s], background: STATE_COLOR[s] }}
                onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, html: <>{STATE_LABEL[s]}: <b>{c[s]}</b> ({Math.round((c[s] / total) * 100)}%)</> })}
                onMouseLeave={() => setTip(null)}
              >
                {c[s] / total >= 0.08 ? c[s] : ""}
              </span>
            ) : null
          )}
        </div>
        <Legend states={STATE_ORDER.filter((s) => c[s])} />
        <div className="stat-row">
          <Stat label="Overdue" value={c.overdue} tone="late" />
          <Stat label="Due in next 2 days" value={tasks.filter((t) => t.status !== "done" && t.due_date && t.due_date >= today && t.due_date <= addDays(today, 2)).length} tone="soon" />
          <Stat label="High priority pending" value={tasks.filter((t) => t.status !== "done" && t.priority === "high").length} tone="high" />
          <Stat label="No due date" value={tasks.filter((t) => t.status !== "done" && !t.due_date).length} />
        </div>
      </div>

      <div className="chart-card">
        <h3>Close timeline</h3>
        <Timeline tasks={tasks} today={today} onTip={setTip} />
      </div>

      <div className="chart-card">
        <h3>By section <span className="hint">click to filter</span></h3>
        {bySection.map((s) => (
          <StackBar key={s.name} label={s.name} tasks={s.tasks} today={today} max={maxSection} onTip={setTip} onClick={() => onPickSection(s.name)} />
        ))}
        <Legend states={STATE_ORDER} />
      </div>

      <div className="chart-card">
        <h3>By person <span className="hint">click to filter</span></h3>
        {owners.slice(0, 8).map((o) => (
          <StackBar key={o.name} label={o.name} tasks={o.tasks} today={today} max={maxOwner} onTip={setTip} onClick={() => onPickOwner(o.name)} />
        ))}
        <Legend states={STATE_ORDER} />
      </div>

      {tip && (
        <div className="chart-tip" style={{ left: tip.x + 14, top: tip.y + 14 }} role="tooltip">
          {tip.html}
        </div>
      )}
    </section>
  );
}
