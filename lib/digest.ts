import { CATEGORIES, db, type Task } from "./db";
import { daysBetween, prettyDate, today } from "./dates";
import { appUrl, escape, slackApi } from "./slack";
import { seedOnce } from "./seed";
import { BRAND_NAME } from "./brand";

/**
 * The daily "pending tasks" message for the team channel.
 * Every open task is listed under its owner (owners are @mentioned so they get notified),
 * with the same flags as the tracker: Overdue, Due today, Due soon, On track, Stuck.
 */

type Flag = "overdue" | "today" | "soon" | "ontrack" | "stuck" | "nodate";
const FLAG_ICON: Record<Flag, string> = { overdue: "🔴", today: "🟠", soon: "🟡", ontrack: "🟢", stuck: "⛔", nodate: "⚪" };
const FLAG_ORDER: Flag[] = ["overdue", "today", "stuck", "soon", "ontrack", "nodate"];

export function flagOf(t: Pick<Task, "status" | "due_date">, base = today()): Flag | "done" {
  if (t.status === "done") return "done";
  if (t.due_date && t.due_date < base) return "overdue";
  if (t.due_date === base) return "today";
  if (t.status === "blocked") return "stuck";
  if (!t.due_date) return "nodate";
  return daysBetween(base, t.due_date) <= 2 ? "soon" : "ontrack";
}

function whenText(t: Task, f: Flag, base: string) {
  if (!t.due_date) return "no due date";
  const d = daysBetween(base, t.due_date);
  if (f === "overdue") return `*${-d}d overdue* (${prettyDate(t.due_date)})`;
  if (f === "today") return "*due today*";
  if (d === 1) return "due tomorrow";
  return `due ${prettyDate(t.due_date)}`;
}

const splitNames = (s: string | null) =>
  (s ?? "")
    .split(/\s*[\/,&+]\s*|\s+and\s+/i)
    .map((n) => n.trim())
    .filter(Boolean);
const first = (n: string) => n.split(/\s+/)[0].toLowerCase();
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export async function buildDigest() {
  await seedOnce();
  const sql = await db();
  const base = today();
  const all = await sql<Task[]>`SELECT * FROM tasks WHERE status <> 'done' OR completed_at > now() - interval '35 days' ORDER BY due_date NULLS LAST, id`;
  const open = all.filter((t) => t.status !== "done");
  const doneRecently = all.filter((t) => t.status === "done" && t.completed_at && Date.now() - new Date(t.completed_at).getTime() < 24 * 3600 * 1000);

  // ---- group pending tasks by person ----
  // first name -> Slack ID, learned from tasks already linked to Slack accounts
  const idByFirst = new Map<string, { id: string; name: string }>();
  for (const t of all) if (t.owner_id && t.owner_name) idByFirst.set(first(t.owner_name), { id: t.owner_id, name: t.owner_name });

  type Group = { key: string; label: string; mention: string | null; tasks: { t: Task; f: Flag; shared: boolean }[] };
  const groups = new Map<string, Group>();
  const add = (key: string, label: string, mention: string | null, t: Task, shared: boolean) => {
    const g = groups.get(key) ?? { key, label, mention, tasks: [] };
    g.tasks.push({ t, f: flagOf(t, base) as Flag, shared });
    groups.set(key, g);
  };
  for (const t of open) {
    if (t.owner_id) {
      add(t.owner_id, t.owner_name ?? "", t.owner_id, t, false);
      continue;
    }
    const names = splitNames(t.owner_name);
    if (!names.length) {
      add("_none", "No owner yet", null, t, false);
      continue;
    }
    for (const n of names) {
      const linked = idByFirst.get(first(n));
      if (linked) add(linked.id, linked.name, linked.id, t, names.length > 1);
      else add(`name:${first(n)}`, capital(n), null, t, names.length > 1);
    }
  }

  const count = (g: Group, f: Flag) => g.tasks.filter((x) => x.f === f).length;
  const ordered = [...groups.values()].sort(
    (a, b) => (a.key === "_none" ? 1 : 0) - (b.key === "_none" ? 1 : 0) || count(b, "overdue") - count(a, "overdue") || b.tasks.length - a.tasks.length
  );

  // ---- totals ----
  const flags = open.map((t) => flagOf(t, base) as Flag);
  const n = (f: Flag) => flags.filter((x) => x === f).length;
  const totalAll = all.length;
  const doneAll = all.length - open.length;

  const dateLabel = new Date(base + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  const blocks: any[] = [
    { type: "header", text: { type: "plain_text", text: `📋 ${BRAND_NAME} · Pending tasks: ${dateLabel}` } },
  ];

  if (!open.length) {
    blocks.push({ type: "section", text: { type: "mrkdwn", text: "🎉 *Nothing pending.* Every task on the tracker is done. Great work, team!" } });
  } else {
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text:
          `*${open.length} pending* · ${doneAll} of ${totalAll} done\n` +
          [
            `🔴 ${n("overdue")} overdue`,
            `🟠 ${n("today")} due today`,
            `🟡 ${n("soon")} due in the next 2 days`,
            n("stuck") ? `⛔ ${n("stuck")} stuck` : "",
            `🟢 ${n("ontrack")} on track`,
            n("nodate") ? `⚪ ${n("nodate")} no date` : "",
            open.filter((t) => t.priority === "high").length ? `❗ ${open.filter((t) => t.priority === "high").length} high priority` : "",
          ]
            .filter(Boolean)
            .join("   "),
      },
    });
    const sections = CATEGORIES.map((c) => {
      const inC = all.filter((t) => t.category === c);
      return inC.length ? `${c} ${inC.filter((t) => t.status === "done").length}/${inC.length}` : "";
    }).filter(Boolean);
    if (sections.length) blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: `Progress: ${sections.join("  ·  ")}` }] });
  }

  for (const g of ordered.slice(0, 20)) {
    const P = { high: 0, medium: 1, low: 2 } as const;
    g.tasks.sort((a, b) => FLAG_ORDER.indexOf(a.f) - FLAG_ORDER.indexOf(b.f) || P[a.t.priority] - P[b.t.priority] || (a.t.due_date ?? "9").localeCompare(b.t.due_date ?? "9") || a.t.id - b.t.id);
    const who = g.mention ? `<@${g.mention}>` : `*${escape(g.label)}*`;
    const late = count(g, "overdue");
    const hi = g.tasks.filter((x) => x.t.priority === "high").length;
    const head = `${who}: *${g.tasks.length} pending*${late ? ` · 🔴 ${late} overdue` : ""}${hi ? ` · ${hi} high priority` : ""}`;
    const lines: string[] = [];
    let used = head.length;
    let hidden = 0;
    for (const { t, f, shared } of g.tasks) {
      let line = `${FLAG_ICON[f]} \`#${t.id}\` ${t.entity ? `[${escape(t.entity)}] ` : ""}${escape(t.title)}: ${whenText(t, f, base)}`;
      if (t.priority === "high") line += " · *High priority*";
      if (t.status === "in_progress") line += " · _In progress_";
      if (t.status === "blocked" && f !== "stuck") line += " · _Stuck_";
      if (shared) line += ` · _shared with ${escape(splitNames(t.owner_name).filter((x) => first(x) !== first(g.label)).map(capital).join(", "))}_`;
      if (t.notes) line += `\n      💬 _${escape(t.notes.split("\n").pop()!.slice(0, 140))}_`;
      if (used + line.length + 60 > 2900) {
        hidden++;
        continue;
      }
      used += line.length + 1;
      lines.push(line);
    }
    if (hidden) lines.push(`…and ${hidden} more on the tracker`);
    blocks.push({ type: "divider" });
    blocks.push({ type: "section", text: { type: "mrkdwn", text: `${head}\n${lines.join("\n")}` } });
  }
  if (ordered.length > 20) blocks.push({ type: "context", elements: [{ type: "mrkdwn", text: `…and ${ordered.length - 20} more people on the tracker` }] });

  if (doneRecently.length) {
    blocks.push({ type: "divider" });
    blocks.push({
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `✅ *Done in the last 24 hours (${doneRecently.length}):* ${doneRecently
            .slice(0, 15)
            .map((t) => (t.entity ? `[${escape(t.entity)}] ` : "") + escape(t.title))
            .join(", ")}${doneRecently.length > 15 ? "…" : ""}`,
        },
      ],
    });
  }

  blocks.push({ type: "divider" });
  blocks.push({
    type: "actions",
    elements: [{ type: "button", text: { type: "plain_text", text: "Open close tracker" }, url: appUrl(), style: "primary" }],
  });
  blocks.push({
    type: "context",
    elements: [{ type: "mrkdwn", text: "Finished something? Type `/task done 8` (use the task's number).  ·  `/task mine` shows your list." }],
  });

  const text = `${BRAND_NAME} · Pending tasks: ${open.length} pending, ${n("overdue")} overdue, ${n("today")} due today.`;
  return { text, blocks: blocks.slice(0, 50), counts: { open: open.length, overdue: n("overdue"), dueToday: n("today"), done: doneRecently.length } };
}

export async function sendDigest(channel = process.env.SLACK_CHANNEL_ID) {
  if (!channel) throw new Error("SLACK_CHANNEL_ID is not set");
  const d = await buildDigest();
  const r = await slackApi("chat.postMessage", { channel, text: d.text, blocks: d.blocks, unfurl_links: false });
  return { ok: r.ok, error: r.error, counts: d.counts };
}

