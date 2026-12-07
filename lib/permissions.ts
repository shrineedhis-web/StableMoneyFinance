import type { Task } from "./db";
import type { AppUser } from "./users";
import type { TaskInput } from "./tasks";

/**
 * Who can change what
 *  - Admin: everything.
 *  - Owner of a task: title, section, due date, priority, status, remarks and reviewer — but not who owns it.
 *  - Reviewer of a task: status and remarks only.
 *  - Everyone else: read-only.
 *  - Only admins delete tasks, reassign owners, import, and manage the team.
 */
export class ForbiddenError extends Error {}

const first = (n: string) => n.trim().split(/\s+/)[0].toLowerCase();
const names = (s: string | null) =>
  (s ?? "")
    .split(/\s*[\/,&+]\s*|\s+and\s+/i)
    .map((x) => x.trim())
    .filter(Boolean);

function matches(id: string | null, name: string | null, u: AppUser) {
  if (id && u.slackId && id === u.slackId) return true;
  if (id && u.slackId && id !== u.slackId) return false; // linked to someone else's Slack account
  const me = first(u.name);
  return names(name).some((n) => first(n) === me);
}

export const isOwner = (u: AppUser, t: Pick<Task, "owner_id" | "owner_name">) => matches(t.owner_id, t.owner_name, u);
export const isReviewer = (u: AppUser, t: Pick<Task, "reviewer_id" | "reviewer_name">) => matches(t.reviewer_id, t.reviewer_name, u);

const OWNER_FIELDS = ["title", "category", "due_date", "priority", "status", "notes", "reviewer_id", "reviewer_name", "recurring", "entity"];
const REVIEWER_FIELDS = ["status", "notes"];

export function allowedFields(u: AppUser, t: Task): "all" | string[] {
  if (u.role === "admin") return "all";
  if (isOwner(u, t)) return OWNER_FIELDS;
  if (isReviewer(u, t)) return REVIEWER_FIELDS;
  return [];
}

export function canEdit(u: AppUser, t: Task) {
  const a = allowedFields(u, t);
  return a === "all" || a.length > 0;
}

/** Throws if this person may not make this change. */
export function checkUpdate(u: AppUser, t: Task, patch: TaskInput) {
  const allowed = allowedFields(u, t);
  if (allowed === "all") return;
  const cap = (n: string) => n.charAt(0).toUpperCase() + n.slice(1);
  const who = t.owner_name ? names(t.owner_name).map(cap).join(", ") : "its owner";
  if (!allowed.length) throw new ForbiddenError(`Only ${who} or an admin can update #${t.id} ${t.title}.`);
  const bad = Object.keys(patch).filter((k) => (patch as any)[k] !== undefined && !allowed.includes(k));
  // sending the same owner back unchanged is fine
  const realBad = bad.filter((k) => (patch as any)[k] !== (t as any)[k]);
  if (realBad.length) {
    const what = realBad.some((k) => k.startsWith("owner")) ? "change who owns a task" : `change ${realBad.join(", ").replace(/_/g, " ")}`;
    throw new ForbiddenError(`Only an admin can ${what}.`);
  }
}

/** Members add tasks for themselves; admins can assign anyone. */
export function prepareCreate(u: AppUser, input: TaskInput): TaskInput {
  if (u.role === "admin") return input;
  const ownerOk = !input.owner_name || first(input.owner_name) === first(u.name);
  if (!ownerOk) throw new ForbiddenError("You can add tasks for yourself. Ask an admin to assign tasks to others.");
  return { ...input, owner_id: u.slackId, owner_name: u.name };
}

export function checkDelete(u: AppUser) {
  if (u.role !== "admin") throw new ForbiddenError("Only an admin can delete tasks.");
}
export function checkAdmin(u: AppUser) {
  if (u.role !== "admin") throw new ForbiddenError("Only an admin can do that.");
}
