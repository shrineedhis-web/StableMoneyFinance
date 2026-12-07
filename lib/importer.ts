import { CATEGORIES, db, type Priority, type Status } from "./db";
import { listMembers, postToChannel } from "./slack";
import { createTask, type Actor } from "./tasks";

export type ImportRow = {
  line: number;
  title: string;
  category: string;
  owner_name: string | null;
  owner_id: string | null;
  reviewer_name: string | null;
  reviewer_id: string | null;
  due_date: string | null;
  status: Status;
  priority: Priority;
  completed_at: string | null;
  notes: string | null;
  entity: string | null;
};

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Dates as they come out of Excel: 12-Dec-26, 12 Dec 2026, 12/12/2026 (day first), 2026-12-12. */
export function parseSheetDate(raw: string): string | null | "invalid" {
  const s = raw.trim();
  if (!s) return null;
  const iso = (y: number, m: number, d: number) => {
    if (y < 100) y += 2000;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "invalid" as const;
    return dt.toISOString().slice(0, 10);
  };
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-\s/.]([A-Za-z]{3,9})[-\s/.,]*(\d{2,4})$/);
  if (m && MONTHS[m[2].toLowerCase().slice(0, 3)]) return iso(+m[3], MONTHS[m[2].toLowerCase().slice(0, 3)], +m[1]);
  m = s.match(/^([A-Za-z]{3,9})[-\s/.](\d{1,2})[-\s/.,]*(\d{2,4})$/);
  if (m && MONTHS[m[1].toLowerCase().slice(0, 3)]) return iso(+m[3], MONTHS[m[1].toLowerCase().slice(0, 3)], +m[2]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); // day/month/year (Indian format)
  if (m) return iso(+m[3], +m[2], +m[1]);
  return "invalid";
}

export function parseStatus(raw: string): Status | null {
  const s = raw.trim().toLowerCase();
  if (!s || /not\s*started|to\s*do|todo|pending|open|yet to start/.test(s)) return "todo";
  if (/progress|doing|wip|working|started/.test(s)) return "in_progress";
  if (/done|complete|closed|finished/.test(s)) return "done";
  if (/stuck|block|hold|waiting/.test(s)) return "blocked";
  return null;
}

export function parsePriority(raw: string): Priority | null {
  const s = raw.trim().toLowerCase();
  if (!s) return "medium";
  if (/^(h|high|urgent|critical|p1|1)$/.test(s) || s.startsWith("high")) return "high";
  if (/^(m|med|medium|normal|p2|2)$/.test(s) || s.startsWith("med")) return "medium";
  if (/^(l|low|p3|3)$/.test(s) || s.startsWith("low")) return "low";
  return null;
}

function column(headers: string[], ...patterns: RegExp[]) {
  return headers.findIndex((h) => patterns.some((p) => p.test(h)));
}

/** Parse rows copied straight out of Excel / Google Sheets (tab-separated, with the header row). */
export function parseSheet(text: string): { rows: ImportRow[]; warnings: string[]; error?: string } {
  const lines = text.replace(/\r/g, "").split("\n");
  const headerIdx = lines.findIndex((l) => /task|schedule/i.test(l) && /\t/.test(l));
  if (headerIdx < 0) return { rows: [], warnings: [], error: "Please include the header row (the row with “Schedule / Task”, “Owner”, “Due Date”…)." };
  const headers = lines[headerIdx].split("\t").map((h) => h.trim().toLowerCase());
  const col = {
    title: column(headers, /schedule|task|activity|item/),
    category: column(headers, /section|category|area|group/),
    owner: column(headers, /owner|assigned|responsible|doer/),
    due: column(headers, /due/),
    status: column(headers, /^status/),
    priority: column(headers, /priority|importance|urgency/),
    completed: column(headers, /completed|done on|closed on/),
    reviewer: column(headers, /review/),
    notes: column(headers, /remark|note|comment/),
    entity: column(headers, /^entity|company|legal entity/),
  };
  if (col.title < 0) return { rows: [], warnings: [], error: "Couldn't find a “Task” column in the header row." };

  const rows: ImportRow[] = [];
  const warnings: string[] = [];
  const completedButNotDone: string[] = [];
  const noDate: string[] = [];
  lines.slice(headerIdx + 1).forEach((l, i) => {
    const cells = l.split("\t");
    const get = (c: number) => (c >= 0 ? (cells[c] ?? "").trim() : "");
    const title = get(col.title).replace(/[\s-]+$/, "").replace(/\s+/g, " ");
    if (!title) return; // blank row
    const n = rows.length + 1;
    const rawCat = get(col.category);
    const category = CATEGORIES.find((c) => c.toLowerCase() === rawCat.toLowerCase()) ?? (rawCat ? rawCat : "Other");
    if (rawCat && !CATEGORIES.some((c) => c.toLowerCase() === rawCat.toLowerCase()))
      warnings.push(`Row ${n} (${title}): section “${rawCat}” isn't in the list, so it was filed under Other.`);
    const due = parseSheetDate(get(col.due));
    if (due === "invalid") warnings.push(`Row ${n} (${title}): couldn't read the due date “${get(col.due)}”, so it has no date.`);
    if (due === null) noDate.push(title);
    const status = parseStatus(get(col.status));
    if (status === null) warnings.push(`Row ${n} (${title}): unknown status “${get(col.status)}”, imported as Not started.`);
    const priority = parsePriority(get(col.priority));
    if (priority === null) warnings.push(`Row ${n} (${title}): unknown priority “${get(col.priority)}”, imported as Medium.`);
    const completed = parseSheetDate(get(col.completed));
    const st = status ?? "todo";
    if (completed && completed !== "invalid" && st !== "done") completedButNotDone.push(title);
    rows.push({
      line: headerIdx + i + 2,
      title,
      category: CATEGORIES.includes(category as any) ? category : "Other",
      owner_name: get(col.owner) || null,
      owner_id: null,
      reviewer_name: get(col.reviewer) || null,
      reviewer_id: null,
      due_date: due === "invalid" ? null : due,
      status: st,
      priority: priority ?? "medium",
      completed_at: st === "done" && completed && completed !== "invalid" ? `${completed}T12:00:00Z` : null,
      notes: get(col.notes) || null,
      entity: get(col.entity) || null,
    });
  });
  if (completedButNotDone.length)
    warnings.push(
      `${completedButNotDone.length} ${completedButNotDone.length === 1 ? "row has" : "rows have"} a “Completed On” date but the status isn't Done (${completedButNotDone.join(", ")}). They were kept as their status says. If they're finished, tick them off after importing.`
    );
  if (noDate.length) warnings.push(`No due date: ${noDate.join(", ")}.`);
  return { rows, warnings };
}

/** Match plain names ("Adarsh") to Slack members so mentions and "Just me" work right away. */
async function linkPeople(rows: ImportRow[]) {
  const members = await listMembers().catch(() => []);
  if (!members.length) return;
  const find = (name: string | null) => {
    if (!name || /[\/,&+]/.test(name)) return null; // shared rows stay as plain text
    const k = name.trim().toLowerCase();
    const hits = members.filter((m) => m.name.toLowerCase() === k || m.name.toLowerCase().split(/\s+/)[0] === k);
    return hits.length === 1 ? hits[0] : null; // only link when it's unambiguous
  };
  for (const r of rows) {
    const o = find(r.owner_name);
    if (o) [r.owner_id, r.owner_name] = [o.id, o.name];
    const rv = find(r.reviewer_name);
    if (rv) [r.reviewer_id, r.reviewer_name] = [rv.id, rv.name];
  }
}

export async function importRows(rows: ImportRow[], actor: Actor, opts: { announce?: boolean; period?: string } = {}) {
  await linkPeople(rows);
  const sql = await db();
  let created = 0;
  const skipped: string[] = [];
  for (const r of rows) {
    // skip exact duplicates that are still open, so pasting twice is harmless
    const [dupe] = await sql`
      SELECT id FROM tasks WHERE lower(title) = lower(${r.title}) AND category = ${r.category} AND entity IS NOT DISTINCT FROM ${r.entity}
        AND due_date IS NOT DISTINCT FROM ${r.due_date}::date AND status <> 'done'
        ${opts.period ? sql`AND period = ${opts.period}` : sql``}`;
    if (dupe) {
      skipped.push(r.title);
      continue;
    }
    await createTask(
      {
        title: r.title,
        category: r.category,
        owner_id: r.owner_id,
        owner_name: r.owner_name,
        reviewer_id: r.reviewer_id,
        reviewer_name: r.reviewer_name,
        due_date: r.due_date,
        status: r.status,
        priority: r.priority,
        completed_at: r.completed_at,
        ...(opts.period ? { period: opts.period } : {}),
        notes: r.notes,
        entity: r.entity,
      },
      actor,
      "import",
      { notify: false }
    );
    created++;
  }
  if (created && opts.announce !== false) {
    const who = actor.id && !actor.id.startsWith("UDEV") ? `<@${actor.id}>` : actor.name;
    await postToChannel(`📥 ${actor.name} imported ${created} tasks into the tracker`, [
      { type: "section", text: { type: "mrkdwn", text: `📥 ${who} imported *${created} tasks* into the tracker.` } },
    ]);
  }
  return { created, skipped };
}
