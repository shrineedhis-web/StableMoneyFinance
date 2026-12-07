export type Status = "todo" | "in_progress" | "blocked" | "done";
export type Priority = "low" | "medium" | "high";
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
  due_date: string | null;
  created_by: string | null;
  source: "web" | "slack";
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  entity: string | null;
  period: string;
  recurring: boolean;
  due_day: number | null;
};

/** "2026-11" -> "November 2026" */
export function periodLabel(p: string) {
  const [y, m] = p.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}
export function shiftPeriod(p: string, n: number) {
  const [y, m] = p.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}
export const PRIORITY_LABEL: Record<Priority, string> = { high: "High", medium: "Medium", low: "Low" };
export const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
export type Member = { id: string; name: string };
export type Me = { id: string; name: string; role: "admin" | "member"; slackId: string | null };

// Mirrors lib/permissions.ts (the server enforces the same rules).
const firstLower = (n: string) => n.trim().split(/\s+/)[0].toLowerCase();
const splitNames = (s: string | null) => (s ?? "").split(/\s*[\/,&+]\s*|\s+and\s+/i).map((x) => x.trim()).filter(Boolean);
function personMatches(id: string | null, name: string | null, me: Me) {
  if (id && me.slackId) return id === me.slackId;
  return splitNames(name).some((n) => firstLower(n) === firstLower(me.name));
}
export const ownsTask = (me: Me, t: Task) => personMatches(t.owner_id, t.owner_name, me);
export const reviewsTask = (me: Me, t: Task) => personMatches(t.reviewer_id, t.reviewer_name, me);
/** "all" for admins, "owner" (most fields), "reviewer" (status + remarks), or null (read-only). */
export function accessTo(me: Me, t: Task): "all" | "owner" | "reviewer" | null {
  if (me.role === "admin") return "all";
  if (ownsTask(me, t)) return "owner";
  if (reviewsTask(me, t)) return "reviewer";
  return null;
}

export const STATUS_LABEL: Record<Status, string> = {
  todo: "Not started",
  in_progress: "In progress",
  blocked: "Stuck",
  done: "Done",
};

/** What a task "is" right now, for charts and flags. Overdue wins over the status. */
export type State = "done" | "in_progress" | "stuck" | "overdue" | "not_started";
export const STATE_ORDER: State[] = ["done", "in_progress", "stuck", "overdue", "not_started"];
export const STATE_LABEL: Record<State, string> = {
  done: "Done",
  in_progress: "In progress",
  stuck: "Stuck",
  overdue: "Overdue",
  not_started: "Not started",
};
// Validated with the dataviz palette checker (status job; "not started" is the neutral remaining track)
export const STATE_COLOR: Record<State, string> = {
  done: "#0aac23",
  in_progress: "#257de0",
  stuck: "#f18a59",
  overdue: "#dc3c3d",
  not_started: "#d5dce5",
};

export function stateOf(t: Task, today: string): State {
  if (t.status === "done") return "done";
  if (t.due_date && t.due_date < today) return "overdue";
  if (t.status === "blocked") return "stuck";
  if (t.status === "in_progress") return "in_progress";
  return "not_started";
}

export const diffDays = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const niceDate = (iso: string) =>
  new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const sheetDate = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? iso + "T00:00:00Z" : iso);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit", timeZone: "UTC" }).replace(/ /g, "-");
};
export const firstName = (n: string | null) => (n ? n.trim().split(/\s+/)[0] : "");
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Avinash/gokul/Shrineedhi" -> ["Avinash","Gokul","Shrineedhi"] */
export const ownerNames = (t: Pick<Task, "owner_name">) =>
  (t.owner_name ?? "")
    .split(/\s*[\/,&+]\s*|\s+and\s+/i)
    .map((n) => cap(firstName(n).toLowerCase()))
    .filter(Boolean);
