import postgres from "postgres";

export const STATUSES = ["todo", "in_progress", "blocked", "done"] as const;
export const PRIORITIES = ["low", "medium", "high"] as const;
// Sections of the month-end close checklist. Edit this list to add more.
export const CATEGORIES = ["Balance Sheet", "P&L", "Other"] as const;

export type Status = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];

export type Task = {
  id: number;
  title: string;
  notes: string | null;
  owner_id: string | null;
  owner_name: string | null;
  reviewer_id: string | null;
  reviewer_name: string | null;
  status: Status;
  priority: Priority;
  category: string;
  due_date: string | null; // YYYY-MM-DD
  created_by: string | null;
  source: "web" | "slack";
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  /** Company / legal entity, e.g. "Alpha", "Finserv", "Broking". */
  entity: string | null;
  /** Which month's close this task belongs to, "YYYY-MM" (the November close is worked in December). */
  period: string;
  /** Copy this task into next month's close. */
  recurring: boolean;
  /** Day of the month the task is due, used to set due dates when the task repeats. */
  due_day: number | null;
};

export type TaskEvent = {
  id: number;
  task_id: number;
  actor: string;
  action: string;
  detail: string | null;
  created_at: string;
};

declare global {
  // eslint-disable-next-line no-var
  var __sql: ReturnType<typeof postgres> | undefined;
  // eslint-disable-next-line no-var
  var __schemaReady: Promise<void> | undefined;
}

function client() {
  if (!globalThis.__sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    const local = /localhost|127\.0\.0\.1|\/var\/run/.test(url);
    globalThis.__sql = postgres(url, {
      max: 1, // serverless: one connection per function instance (use the pooled URL)
      ssl: local ? false : "require",
      prepare: false, // compatible with PgBouncer / Neon / Supabase poolers
      idle_timeout: 20,
      types: {
        // keep DATE columns as plain 'YYYY-MM-DD' strings
        date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
      },
    });
  }
  return globalThis.__sql;
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS tasks (
  id           SERIAL PRIMARY KEY,
  title        TEXT NOT NULL,
  notes        TEXT,
  owner_id     TEXT,
  owner_name   TEXT,
  status       TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','in_progress','blocked','done')),
  priority     TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  category     TEXT NOT NULL DEFAULT 'Other',
  due_date     DATE,
  created_by   TEXT,
  source       TEXT NOT NULL DEFAULT 'web',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS tasks_status_due_idx ON tasks (status, due_date);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS reviewer_id TEXT;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS reviewer_name TEXT;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS period TEXT;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS recurring BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS due_day INTEGER;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS entity TEXT;
-- tasks created before periods existed belong to the close of the month before they were created
UPDATE tasks SET period = to_char(created_at - interval '1 month', 'YYYY-MM') WHERE period IS NULL;
UPDATE tasks SET due_day = EXTRACT(DAY FROM due_date)::int WHERE due_day IS NULL AND due_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS tasks_period_idx ON tasks (period);
CREATE TABLE IF NOT EXISTS task_events (
  id         SERIAL PRIMARY KEY,
  task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  actor      TEXT NOT NULL,
  action     TEXT NOT NULL,
  detail     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS task_events_task_idx ON task_events (task_id, created_at DESC);
`;

/** Returns a ready-to-use client, creating tables on first use. */
export async function db() {
  const sql = client();
  if (!globalThis.__schemaReady) {
    globalThis.__schemaReady = sql.unsafe(SCHEMA).then(() => undefined);
    globalThis.__schemaReady.catch(() => (globalThis.__schemaReady = undefined));
  }
  await globalThis.__schemaReady;
  return sql;
}
