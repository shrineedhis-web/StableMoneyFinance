"use client";

import { STATE_COLOR, STATE_LABEL, STATE_ORDER, addDays, stateOf, type State, type Task } from "./types";

/** One strip that says where the close stands: % done, the split by state, and what needs attention. */
export default function CloseBar({ tasks, today }: { tasks: Task[]; today: string }) {
  const c: Record<State, number> = { done: 0, in_progress: 0, stuck: 0, overdue: 0, not_started: 0 };
  for (const t of tasks) c[stateOf(t, today)]++;
  const total = tasks.length;
  const pct = total ? Math.round((c.done / total) * 100) : 0;
  const open = tasks.filter((t) => t.status !== "done");
  const soon = open.filter((t) => t.due_date && t.due_date >= today && t.due_date <= addDays(today, 2)).length;
  const high = open.filter((t) => t.priority === "high").length;

  return (
    <section className="closebar" aria-label={`${pct}% of the close is done: ${c.done} of ${total} tasks`}>
      <div className="cb-figure">
        <span className="cb-pct">{pct}%</span>
        <span className="cb-of">
          closed, {c.done} of {total} tasks
        </span>
      </div>
      <div className="cb-bar">
        <div className="cb-track" role="img" aria-label={STATE_ORDER.filter((s) => c[s]).map((s) => `${STATE_LABEL[s]} ${c[s]}`).join(", ")}>
          {STATE_ORDER.map((s) =>
            c[s] ? (
              <span key={s} className={`cb-seg seg-${s}`} style={{ flexGrow: c[s], background: STATE_COLOR[s] }} title={`${STATE_LABEL[s]}: ${c[s]}`}>
                {c[s] / total >= 0.07 ? c[s] : ""}
              </span>
            ) : null
          )}
        </div>
        <div className="cb-legend">
          {STATE_ORDER.filter((s) => c[s]).map((s) => (
            <span key={s}>
              <i style={{ background: STATE_COLOR[s] }} />
              {STATE_LABEL[s]} {c[s]}
            </span>
          ))}
        </div>
      </div>
      <dl className="cb-facts">
        <div className={c.overdue ? "late" : ""}>
          <dt>Overdue</dt>
          <dd>{c.overdue}</dd>
        </div>
        <div>
          <dt>Due in 2 days</dt>
          <dd>{soon}</dd>
        </div>
        <div>
          <dt>High priority open</dt>
          <dd>{high}</dd>
        </div>
      </dl>
    </section>
  );
}
