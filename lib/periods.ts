import { db, type Task } from "./db";
import { today } from "./dates";
import { postToChannel, appUrl } from "./slack";

/**
 * Close periods. A period is the month being closed, as "YYYY-MM".
 * The close for a month is worked in the following month: in December 2026 the team closes "2026-11".
 */

export const periodOfDate = (iso: string) => iso.slice(0, 7);
export function shiftPeriod(p: string, n: number): string {
  const [y, m] = p.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
export function periodLabel(p: string): string {
  const [y, m] = p.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}
/** The month being closed right now: last month. */
export const closingPeriod = (base = today()) => shiftPeriod(periodOfDate(base), -1);

/** All periods that have tasks, newest first. */
export async function listPeriods(): Promise<string[]> {
  const sql = await db();
  const rows = await sql<{ period: string }[]>`SELECT DISTINCT period FROM tasks WHERE period IS NOT NULL ORDER BY period DESC`;
  return rows.map((r) => r.period);
}

/** The close people are working on: the newest period with tasks, or last month if there are none yet. */
export async function currentPeriod(): Promise<string> {
  const periods = await listPeriods();
  return periods[0] ?? closingPeriod();
}

/** Due date for a repeating task: same day of the month, in the month after the period (clamped to month end). */
export function dueFor(period: string, dueDay: number | null): string | null {
  if (!dueDay) return null;
  const work = shiftPeriod(period, 1);
  const [y, m] = work.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${work}-${String(Math.min(dueDay, last)).padStart(2, "0")}`;
}

/**
 * Start a month's close by copying every repeating task from the most recent earlier close.
 * Owners, reviewers, sections and priorities carry over; status, remarks and dates start fresh.
 * Does nothing if that month already has tasks.
 */
export async function startPeriod(period: string, actorName: string, opts: { announce?: boolean } = {}) {
  const sql = await db();
  const [{ n }] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM tasks WHERE period = ${period}`;
  if (n > 0) return { created: 0, existed: true, from: null as string | null };
  const [src] = await sql<{ period: string }[]>`
    SELECT period FROM tasks WHERE period < ${period} AND recurring GROUP BY period ORDER BY period DESC LIMIT 1`;
  if (!src) return { created: 0, existed: false, from: null };
  const templates = await sql<Task[]>`SELECT * FROM tasks WHERE period = ${src.period} AND recurring ORDER BY id`;
  let created = 0;
  await sql.begin(async (tx: any) => {
    // re-check inside the transaction so two starts can't both copy
    const [{ c }] = await tx`SELECT count(*)::int AS c FROM tasks WHERE period = ${period}`;
    if (c > 0) return;
    for (const t of templates) {
      const [row] = await tx`
        INSERT INTO tasks (title, owner_id, owner_name, reviewer_id, reviewer_name, status, priority, category,
                           due_date, due_day, created_by, source, period, recurring, entity)
        VALUES (${t.title}, ${t.owner_id}, ${t.owner_name}, ${t.reviewer_id}, ${t.reviewer_name}, 'todo', ${t.priority},
                ${t.category}, ${dueFor(period, t.due_day)}, ${t.due_day}, ${actorName}, 'web', ${period}, true, ${t.entity})
        RETURNING id`;
      await tx`INSERT INTO task_events (task_id, actor, action, detail)
               VALUES (${row.id}, ${actorName}, 'created', ${`repeat from ${periodLabel(src.period)}`})`;
      created++;
    }
  });
  if (created && opts.announce !== false) {
    await postToChannel(`🗓️ The ${periodLabel(period)} close has started: ${created} tasks created`, [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `🗓️ *The ${periodLabel(period)} close has started.* ${created} repeating tasks were copied from ${periodLabel(src.period)} with new due dates.\n<${appUrl()}|Open the tracker>`,
        },
      },
    ]);
  }
  return { created, existed: false, from: src.period };
}

let lastAutoCheck = "";
/** Called on page loads and by the daily cron: on/after the 1st, open last month's close if it doesn't exist yet. */
export async function autoStartClose() {
  const day = today();
  if (lastAutoCheck === day) return;
  const target = closingPeriod(day);
  const periods = await listPeriods();
  if (periods.length && !periods.includes(target) && periods[0] < target) await startPeriod(target, "Monthly repeat");
  lastAutoCheck = day;
}
