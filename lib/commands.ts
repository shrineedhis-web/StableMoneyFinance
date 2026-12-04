import { CATEGORIES, PRIORITIES, type Priority, type Task } from "./db";
import { parseDue, today } from "./dates";
import { appUrl, escape, memberName, slackApi, statusLabel, taskLine } from "./slack";
import { createTask, deleteTask, getTask, isOwner, listTasks, updateTask, ValidationError, type Actor, type TaskInput } from "./tasks";
import { ForbiddenError, checkAdmin, checkDelete, checkUpdate, prepareCreate } from "./permissions";
import type { AppUser } from "./users";

export const NOT_REGISTERED = "You don't have a tracker account yet, so you can only view tasks. Ask your finance admin to add you (use the same email as your Slack account).";
import { sendDigest } from "./digest";
import { seedOnce } from "./seed";
import { BRAND_NAME } from "./brand";

type Reply = { response_type: "ephemeral" | "in_channel"; text: string; blocks?: unknown[] };
const reply = (text: string, blocks?: unknown[]): Reply => ({ response_type: "ephemeral", text, blocks });

export const HELP = [
  `*👋 How to use /task: ${BRAND_NAME} close tracker*`,
  "",
  "*The 4 you'll use most*",
  "• `/task` opens a simple form to add a task",
  "• `/task add Bank recon due:fri cat:bs` adds one quickly (it's yours unless you @mention someone; cat: `bs`, `pl` or `other`)",
  "• `/task done 12` marks task 12 as done",
  "• `/task mine` shows your list",
  "",
  "*Also handy*",
  "• `/task p 12 high` sets priority (high, medium, low)  ·  add `p:high` when adding a task",
  "• `/task stuck 12 waiting on bank`  ·  `/task start 12`  ·  `/task assign 12 @priya`  ·  `/task due 12 tomorrow`",
  "• `/task pending` (everything still open)  ·  `/task overdue`  ·  `/task today`  ·  `/task note 12 sent to auditor`",
  "",
  "_Due dates can be words: today, tomorrow, fri, eom (end of month), 10-dec._",
].join("\n");

const CATEGORY_ALIASES: Record<string, string> = { bs: "Balance Sheet", balance: "Balance Sheet", pl: "P&L", pnl: "P&L", pandl: "P&L", profitandloss: "P&L" };

export function resolveCategory(s: string): string | undefined {
  const k = s.toLowerCase().replace(/[^a-z]/g, "");
  if (!k) return undefined;
  if (CATEGORY_ALIASES[k]) return CATEGORY_ALIASES[k];
  return CATEGORIES.find((c) => {
    const ck = c.toLowerCase().replace(/[^a-z]/g, "");
    return ck === k || ck.startsWith(k) || c.toLowerCase().split(/[^a-z]+/).some((w) => w && w.startsWith(k));
  });
}

export function resolvePriority(s: string): Priority | undefined {
  const k = s.toLowerCase();
  if (["h", "hi", "high", "urgent", "p1", "1"].includes(k)) return "high";
  if (["m", "med", "medium", "normal", "p2", "2"].includes(k)) return "medium";
  if (["l", "lo", "low", "p3", "3"].includes(k)) return "low";
  return PRIORITIES.find((p) => p === k);
}

const MENTION = /<@([UW][A-Z0-9]+)(?:\|([^>]+))?>/;

async function ownerFrom(token: string, user: Actor): Promise<{ owner_id: string | null; owner_name: string | null } | null> {
  if (/^(me|myself)$/i.test(token)) return { owner_id: user.id ?? null, owner_name: user.name };
  if (/^(none|nobody|unassigned)$/i.test(token)) return { owner_id: null, owner_name: null };
  const m = token.match(MENTION);
  if (m) return { owner_id: m[1], owner_name: await memberName(m[1], m[2]) };
  return null;
}

/** Parse "Bank rec Nov <@U1|priya> due:fri p:high cat:recon" into task fields. */
export async function parseAdd(text: string, user: Actor) {
  let rest = ` ${text} `;
  const fields: Record<string, any> = {};
  const take = (re: RegExp) => {
    const m = rest.match(re);
    if (m) rest = rest.replace(m[0], " ");
    return m;
  };
  const due = take(/\s(?:due|d|by):(\S+)/i);
  if (due) {
    const d = parseDue(due[1]);
    if (!d) throw new ValidationError(`Couldn't understand due date "${due[1]}". Try today, fri, +3, 10-dec or 2026-12-10.`);
    fields.due_date = d;
  }
  const pri = take(/\s(?:p|pri|priority):(\S+)/i) ?? take(/\s!(high|urgent|low)\b/i);
  if (pri) {
    const p = resolvePriority(pri[1]);
    if (!p) throw new ValidationError(`Priority must be high, medium or low.`);
    fields.priority = p;
  }
  const cat = take(/\s(?:cat|category|c):(?:"([^"]+)"|(\S+))/i);
  if (cat) fields.category = resolveCategory(cat[1] ?? cat[2]) ?? "Other";
  const mention = take(new RegExp(`\\s${MENTION.source}`));
  if (mention) fields.owner = { owner_id: mention[1], owner_name: await memberName(mention[1], mention[2]) };
  else fields.owner = { owner_id: user.id ?? null, owner_name: user.name };

  const title = rest.replace(/\s+/g, " ").trim();
  return { title, ...fields.owner, due_date: fields.due_date, priority: fields.priority, category: fields.category };
}

function ids(args: string[]): number[] {
  const out = args.map((a) => Number(a.replace(/^#/, ""))).filter((n) => Number.isInteger(n) && n > 0);
  if (!out.length) throw new ValidationError("Which task? Give its number, e.g. `/task done 12`.");
  return out;
}

function listReply(title: string, tasks: Task[], empty: string): Reply {
  if (!tasks.length) return reply(empty);
  const base = today();
  const lines = tasks.slice(0, 40).map((t) => taskLine(t, base));
  const more = tasks.length > 40 ? `\n…and ${tasks.length - 40} more — <${appUrl()}|open dashboard>` : "";
  return reply(`${title} (${tasks.length})`, [
    { type: "section", text: { type: "mrkdwn", text: `*${title} (${tasks.length})*\n${lines.join("\n")}${more}` } },
  ]);
}

export async function runCommand(text: string, user: Actor, triggerId?: string, appUser: AppUser | null = null): Promise<Reply | null> {
  await seedOnce();
  // every change goes through the same permission rules as the website
  const upd = async (id: number, patch: TaskInput, _u?: unknown, _s?: unknown) => {
    if (!appUser) throw new ForbiddenError(NOT_REGISTERED);
    const task = await getTask(id);
    if (!task) throw new ValidationError(`Task #${id} not found`);
    checkUpdate(appUser, task, patch);
    return updateTask(id, patch, user, "slack");
  };
  const guardCreate = (input: TaskInput) => {
    if (!appUser) throw new ForbiddenError(NOT_REGISTERED);
    const out = prepareCreate(appUser, input);
    return appUser.role === "admin" ? out : { ...out, owner_id: user.id ?? null, owner_name: appUser.name };
  };
  const trimmed = text.trim();
  if (!trimmed) {
    if (triggerId) {
      const r = await slackApi("views.open", { trigger_id: triggerId, view: newTaskModal(user.id) });
      if (r.ok) return null; // modal opened; empty 200 response
    }
    return reply(HELP);
  }
  const [cmdRaw, ...args] = trimmed.split(/\s+/);
  const cmd = cmdRaw.toLowerCase();
  const argText = trimmed.slice(cmdRaw.length).trim();
  const base = today();

  switch (cmd) {
    case "help":
    case "?":
      return reply(HELP);

    case "add":
    case "new":
    case "create": {
      const input = await parseAdd(argText, user);
      if (!input.title) throw new ValidationError("Give the task a title, e.g. `/task add Post Nov accruals due:fri`.");
      const t = await createTask(guardCreate(input), user, "slack");
      return reply(`Added #${t.id}`, [{ type: "section", text: { type: "mrkdwn", text: `✅ Added\n${taskLine(t, base)}` } }]);
    }

    case "done":
    case "complete":
    case "close":
    case "finish": {
      const done: string[] = [];
      for (const id of ids(args)) {
        const t = await upd(id, { status: "done" }, user, "slack");
        done.push(`#${t.id} ${escape(t.title)}`);
      }
      return reply(`✅ Marked done: ${done.join(", ")}`);
    }

    case "start":
    case "wip":
    case "doing": {
      const t = await upd(ids(args)[0], { status: "in_progress" }, user, "slack");
      return reply(`▶️ #${t.id} ${escape(t.title)} is now In progress`);
    }

    case "reopen":
    case "todo":
    case "undo": {
      const t = await upd(ids(args)[0], { status: "todo" }, user, "slack");
      return reply(`↩️ #${t.id} ${escape(t.title)} reopened`);
    }

    case "block":
    case "blocked":
    case "stuck":
    case "waiting": {
      const [id] = ids(args.slice(0, 1));
      const reason = args.slice(1).join(" ");
      const before = await getTask(id);
      if (!before) throw new ValidationError(`Task #${id} not found`);
      const notes = reason ? [before.notes, `Stuck (${base}, ${user.name}): ${reason}`].filter(Boolean).join("\n") : undefined;
      const t = await upd(id, { status: "blocked", ...(notes ? { notes } : {}) }, user, "slack");
      return reply(`⛔ #${t.id} ${escape(t.title)} marked stuck${reason ? ` — ${escape(reason)}` : ""}`);
    }

    case "assign":
    case "owner": {
      const [id] = ids(args.slice(0, 1));
      const owner = await ownerFrom(args[1] ?? "", user);
      if (!owner) throw new ValidationError("Assign to whom? e.g. `/task assign 12 @priya` or `/task assign 12 me`.");
      const t = await upd(id, owner, user, "slack");
      return reply(`👤 #${t.id} ${escape(t.title)} → ${t.owner_id ? `<@${t.owner_id}>` : "unassigned"}`);
    }

    case "due": {
      const [id] = ids(args.slice(0, 1));
      const raw = args.slice(1).join(" ");
      const d = /^(none|clear)$/i.test(raw) ? null : parseDue(raw);
      if (d === null && !/^(none|clear)$/i.test(raw))
        throw new ValidationError(`Couldn't understand "${raw}". Try today, fri, +3, eom, 10-dec or 2026-12-10.`);
      const t = await upd(id, { due_date: d }, user, "slack");
      return reply(`📅 #${t.id} ${escape(t.title)} — ${t.due_date ? `due ${t.due_date}` : "due date cleared"}`);
    }

    case "p":
    case "priority": {
      const [id] = ids(args.slice(0, 1));
      const p = resolvePriority(args[1] ?? "");
      if (!p) throw new ValidationError("Priority must be high, medium or low.");
      const t = await upd(id, { priority: p }, user, "slack");
      return reply(`#${t.id} priority → ${t.priority}`);
    }

    case "note":
    case "comment": {
      const [id] = ids(args.slice(0, 1));
      const note = args.slice(1).join(" ");
      if (!note) throw new ValidationError("Add some text, e.g. `/task note 12 waiting on bank statement`.");
      const before = await getTask(id);
      if (!before) throw new ValidationError(`Task #${id} not found`);
      const t = await upd(id, { notes: [before.notes, `${base} ${user.name}: ${note}`].filter(Boolean).join("\n") }, user, "slack");
      return reply(`📝 Note added to #${t.id}`);
    }

    case "rename":
    case "title": {
      const [id] = ids(args.slice(0, 1));
      const t = await upd(id, { title: args.slice(1).join(" ") }, user, "slack");
      return reply(`✏️ #${t.id} renamed to ${escape(t.title)}`);
    }

    case "show":
    case "view":
    case "info": {
      const t = await getTask(ids(args)[0]);
      if (!t) throw new ValidationError("Task not found");
      return reply(`#${t.id}`, [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `${taskLine(t, base)}\nStatus: *${statusLabel(t.status)}* · Priority: *${t.priority.charAt(0).toUpperCase() + t.priority.slice(1)}* · Added by ${t.created_by ?? "—"}${
              t.notes ? `\n>${escape(t.notes).replace(/\n/g, "\n>")}` : ""
            }`,
          },
        },
      ]);
    }

    case "mine":
    case "my": {
      const all = await listTasks({ includeDoneDays: 0 });
      return listReply("Your open tasks", all.filter((t) => t.status !== "done" && isOwner(t, user.id, user.name)), "You have no open tasks 🎉");
    }
    case "list":
    case "pending":
    case "open":
    case "all": {
      const all = await listTasks({ includeDoneDays: 0 });
      return listReply("Open tasks", all.filter((t) => t.status !== "done"), "No open tasks 🎉");
    }
    case "overdue": {
      const all = await listTasks({ includeDoneDays: 0 });
      return listReply("Overdue", all.filter((t) => t.status !== "done" && t.due_date && t.due_date < base), "Nothing overdue 🎉");
    }
    case "today": {
      const all = await listTasks({ includeDoneDays: 0 });
      return listReply("Due today", all.filter((t) => t.status !== "done" && t.due_date === base), "Nothing due today");
    }

    case "digest":
    case "summary": {
      if (!appUser) throw new ForbiddenError(NOT_REGISTERED);
      checkAdmin(appUser);
      const r = await sendDigest();
      return reply(r.ok ? "📋 Posted the pending-tasks list to the channel." : `Couldn't post the summary: ${r.error}`);
    }

    case "delete":
    case "remove": {
      const [id] = ids(args);
      if (!appUser) throw new ForbiddenError(NOT_REGISTERED);
      checkDelete(appUser);
      await deleteTask(id, user);
      return reply(`🗑️ Deleted #${id}`);
    }

    default: {
      return reply(`I don't know \`${escape(cmdRaw)}\`. To add a task use \`/task add ${escape(trimmed)}\`.\n\n${HELP}`);
    }
  }
}

// ---------- modal ----------
const opt = (text: string, value = text) => ({ text: { type: "plain_text", text }, value });

export function newTaskModal(userId?: string) {
  return {
    type: "modal",
    callback_id: "new_task",
    title: { type: "plain_text", text: "New close task" },
    submit: { type: "plain_text", text: "Add task" },
    close: { type: "plain_text", text: "Cancel" },
    blocks: [
      { type: "input", block_id: "title", label: { type: "plain_text", text: "Task" }, element: { type: "plain_text_input", action_id: "v", placeholder: { type: "plain_text", text: "e.g. Post November accruals" } } },
      { type: "input", block_id: "owner", label: { type: "plain_text", text: "Owner" }, element: { type: "users_select", action_id: "v", ...(userId ? { initial_user: userId } : {}) } },
      { type: "input", block_id: "due", optional: true, label: { type: "plain_text", text: "Due date" }, element: { type: "datepicker", action_id: "v", initial_date: today() } },
      {
        type: "input",
        block_id: "priority",
        label: { type: "plain_text", text: "Priority" },
        element: { type: "static_select", action_id: "v", initial_option: opt("Medium", "medium"), options: [opt("High", "high"), opt("Medium", "medium"), opt("Low", "low")] },
      },
      {
        type: "input",
        block_id: "category",
        label: { type: "plain_text", text: "Category" },
        element: { type: "static_select", action_id: "v", initial_option: opt("Other"), options: CATEGORIES.map((c) => opt(c)) },
      },
      { type: "input", block_id: "notes", optional: true, label: { type: "plain_text", text: "Notes" }, element: { type: "plain_text_input", action_id: "v", multiline: true } },
    ],
  };
}
