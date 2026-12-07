import { CATEGORIES, PRIORITIES, STATUSES, db, type Priority, type Status, type Task, type TaskEvent } from "./db";
import { prettyDate } from "./dates";
import { currentPeriod } from "./periods";
import { escape, isSlackId, postToChannel, statusLabel, taskLine } from "./slack";

export type Actor = { id?: string; name: string };
export type TaskInput = {
  title?: string;
  notes?: string | null;
  owner_id?: string | null;
  owner_name?: string | null;
  reviewer_id?: string | null;
  reviewer_name?: string | null;
  status?: Status;
  completed_at?: string | null;
  period?: string;
  recurring?: boolean;
  priority?: Priority;
  category?: string;
  entity?: string | null;
  due_date?: string | null;
};

const actorTag = (a: Actor) => (isSlackId(a.id) && !a.id.startsWith("UDEV") ? `<@${a.id}>` : a.name);

export class ValidationError extends Error {}

function clean(input: TaskInput, partial: boolean): TaskInput {
  const out: TaskInput = {};
  if (input.title !== undefined) {
    const t = String(input.title).trim();
    if (!t) throw new ValidationError("Title is required");
    if (t.length > 300) throw new ValidationError("Title is too long (300 max)");
    out.title = t;
  } else if (!partial) throw new ValidationError("Title is required");
  if (input.notes !== undefined) out.notes = input.notes ? String(input.notes).slice(0, 5000) : null;
  if (input.owner_id !== undefined) out.owner_id = isSlackId(input.owner_id) ? input.owner_id : null;
  if (input.owner_name !== undefined) out.owner_name = input.owner_name ? String(input.owner_name).trim() : null;
  if (input.reviewer_id !== undefined) out.reviewer_id = isSlackId(input.reviewer_id) ? input.reviewer_id : null;
  if (input.reviewer_name !== undefined) out.reviewer_name = input.reviewer_name ? String(input.reviewer_name).trim() : null;
  if (input.status !== undefined) {
    if (!STATUSES.includes(input.status)) throw new ValidationError(`Status must be one of ${STATUSES.join(", ")}`);
    out.status = input.status;
  }
  if (input.priority !== undefined) {
    if (!PRIORITIES.includes(input.priority)) throw new ValidationError(`Priority must be one of ${PRIORITIES.join(", ")}`);
    out.priority = input.priority;
  }
  if (input.category !== undefined) {
    const c = CATEGORIES.find((x) => x.toLowerCase() === String(input.category).toLowerCase());
    out.category = c ?? "Other";
  }
  if (input.entity !== undefined) out.entity = input.entity ? String(input.entity).trim().slice(0, 60) || null : null;
  if (input.due_date !== undefined) {
    if (input.due_date && !/^\d{4}-\d{2}-\d{2}$/.test(input.due_date)) throw new ValidationError("Due date must be YYYY-MM-DD");
    out.due_date = input.due_date || null;
  }
  if (input.recurring !== undefined) out.recurring = !!input.recurring;
  if (input.period !== undefined) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(input.period))) throw new ValidationError("Close period must look like 2026-11");
    out.period = String(input.period);
  }
  return out;
}

export async function listTasks(opts: { includeDoneDays?: number } = {}): Promise<Task[]> {
  const sql = await db();
  const days = opts.includeDoneDays ?? 30;
  return sql<Task[]>`
    SELECT * FROM tasks
    WHERE status <> 'done' OR completed_at > now() - make_interval(days => ${days})
    ORDER BY (status = 'done'), due_date NULLS LAST,
             CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, id`;
}

/** Every task in one month's close (done ones included). */
export async function listTasksForPeriod(period: string): Promise<Task[]> {
  const sql = await db();
  return sql<Task[]>`
    SELECT * FROM tasks WHERE period = ${period}
    ORDER BY (status = 'done'), due_date NULLS LAST,
             CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, id`;
}

export async function getTask(id: number): Promise<Task | null> {
  const sql = await db();
  const [t] = await sql<Task[]>`SELECT * FROM tasks WHERE id = ${id}`;
  return t ?? null;
}

export async function recentEvents(limit = 25): Promise<(TaskEvent & { title: string })[]> {
  const sql = await db();
  return sql<(TaskEvent & { title: string })[]>`
    SELECT e.*, t.title FROM task_events e JOIN tasks t ON t.id = e.task_id
    ORDER BY e.created_at DESC LIMIT ${limit}`;
}

export async function taskHistory(id: number): Promise<TaskEvent[]> {
  const sql = await db();
  return sql<TaskEvent[]>`SELECT * FROM task_events WHERE task_id = ${id} ORDER BY created_at DESC LIMIT 50`;
}

export async function createTask(
  input: TaskInput,
  actor: Actor,
  source: "web" | "slack" | "import",
  opts: { notify?: boolean } = {}
): Promise<Task> {
  const v = clean(input, false);
  const sql = await db();
  const [t] = await sql<Task[]>`
    INSERT INTO tasks (title, notes, owner_id, owner_name, reviewer_id, reviewer_name, status, priority, category,
                       due_date, created_by, source, completed_at, period, recurring, due_day, entity)
    VALUES (${v.title!}, ${v.notes ?? null}, ${v.owner_id ?? null}, ${v.owner_name ?? null}, ${v.reviewer_id ?? null},
            ${v.reviewer_name ?? null}, ${v.status ?? "todo"}, ${v.priority ?? "medium"}, ${v.category ?? "Other"},
            ${v.due_date ?? null}, ${actor.name}, ${source === "import" ? "web" : source},
            ${v.status === "done" ? (input.completed_at ? input.completed_at : sql`now()`) : null},
            ${v.period ?? (await currentPeriod())}, ${v.recurring ?? true},
            ${v.due_date ? Number(v.due_date.slice(8, 10)) : null}, ${v.entity ?? null})
    RETURNING *`;
  await sql`INSERT INTO task_events (task_id, actor, action, detail) VALUES (${t.id}, ${actor.name}, 'created', ${source})`;
  if (opts.notify === false) return t;
  await postToChannel(`🆕 ${actor.name} added #${t.id}: ${t.title}`, [
    { type: "section", text: { type: "mrkdwn", text: `🆕 *New task* added by ${actorTag(actor)}\n${taskLine(t)}` } },
  ]);
  return t;
}

export async function updateTask(id: number, input: TaskInput, actor: Actor, source: "web" | "slack"): Promise<Task> {
  const v = clean(input, true);
  const before = await getTask(id);
  if (!before) throw new ValidationError(`Task #${id} not found`);
  const sql = await db();

  const changes: string[] = [];
  const fields = Object.keys(v) as (keyof TaskInput)[];
  for (const f of fields) {
    if ((before as any)[f] !== (v as any)[f]) changes.push(f);
  }
  if (!changes.length) return before;

  const completedAt =
    v.status === undefined ? before.completed_at : v.status === "done" ? (before.completed_at ?? new Date().toISOString()) : null;

  const [t] = await sql<Task[]>`
    UPDATE tasks SET
      title = ${v.title ?? before.title},
      notes = ${v.notes !== undefined ? v.notes : before.notes},
      owner_id = ${v.owner_id !== undefined ? v.owner_id : before.owner_id},
      owner_name = ${v.owner_name !== undefined ? v.owner_name : before.owner_name},
      reviewer_id = ${v.reviewer_id !== undefined ? v.reviewer_id : before.reviewer_id},
      reviewer_name = ${v.reviewer_name !== undefined ? v.reviewer_name : before.reviewer_name},
      status = ${v.status ?? before.status},
      priority = ${v.priority ?? before.priority},
      category = ${v.category ?? before.category},
      entity = ${v.entity !== undefined ? v.entity : before.entity},
      due_date = ${v.due_date !== undefined ? v.due_date : before.due_date},
      due_day = ${v.due_date !== undefined ? (v.due_date ? Number(v.due_date.slice(8, 10)) : null) : before.due_day},
      recurring = ${v.recurring !== undefined ? v.recurring : before.recurring},
      completed_at = ${completedAt},
      updated_at = now()
    WHERE id = ${id} RETURNING *`;

  // Audit trail + channel notifications for the changes people care about
  const msgs: string[] = [];
  for (const f of changes) {
    let detail = "";
    if (f === "status") {
      detail = `${statusLabel(before.status)} → ${statusLabel(t.status)}`;
      const icon = t.status === "done" ? "✅" : t.status === "blocked" ? "⛔" : t.status === "in_progress" ? "▶️" : "↩️";
      msgs.push(`${icon} *#${t.id}* ${escape(t.title)} — ${detail} (by ${actorTag(actor)})`);
    } else if (f === "owner_id" || f === "owner_name") {
      if (f === "owner_name" && changes.includes("owner_id")) continue;
      detail = `${before.owner_name ?? "unassigned"} → ${t.owner_name ?? "unassigned"}`;
      msgs.push(`👤 *#${t.id}* ${escape(t.title)} reassigned to ${t.owner_id ? `<@${t.owner_id}>` : t.owner_name ?? "nobody"} (by ${actorTag(actor)})`);
    } else if (f === "due_date") {
      detail = `${prettyDate(before.due_date)} → ${prettyDate(t.due_date)}`;
      msgs.push(`📅 *#${t.id}* ${escape(t.title)} due date ${detail} (by ${actorTag(actor)})`);
    } else if (f === "reviewer_id" || f === "reviewer_name") {
      if (f === "reviewer_name" && changes.includes("reviewer_id")) continue;
      detail = `${before.reviewer_name ?? "none"} → ${t.reviewer_name ?? "none"}`;
    } else if (f === "title") detail = `"${before.title}" → "${t.title}"`;
    else if (f === "priority") detail = `${before.priority} → ${t.priority}`;
    else if (f === "category") detail = `${before.category} → ${t.category}`;
    else if (f === "entity") detail = `${before.entity ?? "none"} → ${t.entity ?? "none"}`;
    else if (f === "notes") detail = "notes edited";
    else if (f === "recurring") detail = t.recurring ? "repeats monthly" : "doesn't repeat";
    await sql`INSERT INTO task_events (task_id, actor, action, detail)
              VALUES (${id}, ${actor.name}, ${f === "owner_name" || f === "owner_id" ? "owner" : f.startsWith("reviewer") ? "reviewer" : f}, ${`${detail} (${source})`})`;
  }
  if (msgs.length) await postToChannel(msgs.join("\n"), [
    { type: "section", text: { type: "mrkdwn", text: msgs.join("\n") } },
  ]);
  return t;
}

/**
 * Tasks imported from a spreadsheet carry plain names ("Adarsh"). When that person signs in with Slack
 * (or runs /task), link those tasks to their Slack account so "Just me", @mentions and DMs work.
 */
export async function claimTasksByName(uid: string, fullName: string) {
  const names = [...new Set([fullName, fullName.split(/\s+/)[0]].map((n) => n.trim().toLowerCase()).filter(Boolean))];
  if (!names.length) return;
  const sql = await db();
  await sql`UPDATE tasks SET owner_id = ${uid} WHERE owner_id IS NULL AND lower(trim(owner_name)) IN ${sql(names)}`;
  await sql`UPDATE tasks SET reviewer_id = ${uid} WHERE reviewer_id IS NULL AND lower(trim(reviewer_name)) IN ${sql(names)}`;
}

/** True if a task belongs to this person — by Slack ID, or by name for shared rows like "Avinash/Gokul". */
export function isOwner(t: Pick<Task, "owner_id" | "owner_name">, uid?: string, name?: string) {
  if (uid && t.owner_id === uid) return true;
  if (t.owner_id || !t.owner_name || !name) return false;
  const first = name.split(/\s+/)[0].toLowerCase();
  return t.owner_name.toLowerCase().split(/\s*[\/,&+]\s*|\s+and\s+/).some((n) => n.trim() === first || n.trim() === name.toLowerCase());
}

export async function deleteTask(id: number, actor: Actor): Promise<void> {
  const t = await getTask(id);
  if (!t) throw new ValidationError(`Task #${id} not found`);
  const sql = await db();
  await sql`DELETE FROM tasks WHERE id = ${id}`;
  await postToChannel(`🗑️ #${id} ${t.title} deleted by ${actor.name}`, [
    { type: "section", text: { type: "mrkdwn", text: `🗑️ *#${id}* ${escape(t.title)} deleted by ${actorTag(actor)}` } },
  ]);
}
