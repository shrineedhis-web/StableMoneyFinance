import crypto from "node:crypto";
import type { Task } from "./db";
import { daysBetween, prettyDate, today } from "./dates";

const API = () => process.env.SLACK_API_BASE || "https://slack.com/api";

export function appUrl(req?: Request): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return req ? new URL(req.url).origin : "http://localhost:3000";
}

/** Real Slack user IDs look like U0123ABCD / W0123ABCD. Name-only sign-ins use "name:…" and are never @mentioned. */
export const isSlackId = (id: string | null | undefined): id is string => !!id && /^[UW][A-Z0-9]{2,}$/.test(id);

/** Verify a request really came from Slack (signing secret, v0 scheme, 5-minute replay window). */
export function verifySlack(req: Request, rawBody: string): boolean {
  const secret = process.env.SLACK_SIGNING_SECRET;
  if (!secret) return false;
  const ts = req.headers.get("x-slack-request-timestamp");
  const sig = req.headers.get("x-slack-signature");
  if (!ts || !sig) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const mine = "v0=" + crypto.createHmac("sha256", secret).update(`v0:${ts}:${rawBody}`).digest("hex");
  const a = Buffer.from(mine);
  const b = Buffer.from(sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function slackApi<T = any>(method: string, body: Record<string, unknown>): Promise<T> {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) throw new Error("SLACK_BOT_TOKEN is not set");
  const res = await fetch(`${API()}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as any;
  if (!json.ok) console.error(`Slack ${method} failed:`, json.error, json.response_metadata ?? "");
  return json as T;
}

/** Post to the team channel. Never throws: Slack being down must not break the tracker. */
export async function postToChannel(text: string, blocks?: unknown[]) {
  const channel = process.env.SLACK_CHANNEL_ID;
  if (!channel || !process.env.SLACK_BOT_TOKEN) return;
  try {
    await slackApi("chat.postMessage", { channel, text, blocks, unfurl_links: false });
  } catch (e) {
    console.error("postToChannel failed", e);
  }
}

// ---------- workspace members (for the assignee picker & name lookup) ----------
export type Member = { id: string; name: string; avatar?: string };
let memberCache: { at: number; list: Member[] } | null = null;

export async function listMembers(): Promise<Member[]> {
  if (memberCache && Date.now() - memberCache.at < 10 * 60 * 1000) return memberCache.list;
  if (!process.env.SLACK_BOT_TOKEN) return [];
  const out: Member[] = [];
  let cursor: string | undefined;
  do {
    const r = await slackApi("users.list", { limit: 200, cursor });
    if (!r.ok) break;
    for (const u of r.members ?? []) {
      if (u.deleted || u.is_bot || u.id === "USLACKBOT") continue;
      out.push({
        id: u.id,
        name: u.profile?.display_name || u.profile?.real_name || u.real_name || u.name,
        avatar: u.profile?.image_48,
      });
    }
    cursor = r.response_metadata?.next_cursor || undefined;
  } while (cursor);
  out.sort((a, b) => a.name.localeCompare(b.name));
  memberCache = { at: Date.now(), list: out };
  return out;
}

/** Slack profile email (needs the users:read.email scope) — used to match a Slack user to their tracker account. */
export async function slackEmail(id: string): Promise<string | null> {
  if (!process.env.SLACK_BOT_TOKEN) return null;
  try {
    const r = await slackApi("users.info", { user: id });
    return r.ok ? r.user?.profile?.email ?? null : null;
  } catch {
    return null;
  }
}

export async function memberName(id: string, fallback?: string): Promise<string> {
  const m = (await listMembers().catch(() => [])).find((x) => x.id === id);
  return m?.name || fallback || id;
}

// ---------- formatting ----------
const STATUS_LABEL: Record<string, string> = {
  todo: "Not started",
  in_progress: "In progress",
  blocked: "Stuck",
  done: "Done",
};

export function statusLabel(s: string) {
  return STATUS_LABEL[s] ?? s;
}

export function who(t: Pick<Task, "owner_id" | "owner_name">) {
  return t.owner_id ? `<@${t.owner_id}>` : t.owner_name || "_unassigned_";
}

export function dueText(t: Pick<Task, "due_date" | "status">, base = today()) {
  if (!t.due_date) return "no due date";
  if (t.status === "done") return `due ${prettyDate(t.due_date)}`;
  const d = daysBetween(base, t.due_date);
  if (d < 0) return `*${-d}d overdue* (${prettyDate(t.due_date)})`;
  if (d === 0) return "*due today*";
  if (d === 1) return "due tomorrow";
  return `due ${prettyDate(t.due_date)}`;
}

export function taskLine(t: Task, base = today()) {
  return `*#${t.id}* ${t.entity ? `[${escape(t.entity)}] ` : ""}${escape(t.title)}${t.priority === "high" && t.status !== "done" ? " · *High priority*" : ""} · ${who(t)} · ${dueText(t, base)}${
    t.category && t.category !== "Other" ? ` · _${t.category}_` : ""
  }`;
}

export function escape(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** A section block with a "Done" button next to the task. */
export function taskBlockWithDone(t: Task, base = today()) {
  return {
    type: "section",
    text: {
      type: "mrkdwn",
      text: taskLine(t, base) + (t.notes ? `\n>💬 ${escape(t.notes.split("\n").pop()!.slice(0, 200))}` : ""),
    },
    accessory: {
      type: "button",
      text: { type: "plain_text", text: "✓ Mark done" },
      action_id: "task_done",
      value: String(t.id),
    },
  };
}
