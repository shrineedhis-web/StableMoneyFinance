import { db } from "./db";
import { listMembers } from "./slack";

export type PersonOption = { key: string; name: string };

/** Everyone who can sign in: Slack members (if Slack is connected) + names already on the tracker. */
export async function peopleOptions(): Promise<PersonOption[]> {
  const out: PersonOption[] = [];
  const seen = new Set<string>();
  const first = (n: string) => n.trim().split(/\s+/)[0].toLowerCase();
  for (const m of await listMembers().catch(() => [])) {
    if (seen.has(first(m.name))) continue;
    seen.add(first(m.name));
    out.push({ key: m.id, name: m.name });
  }
  const sql = await db();
  const rows = await sql<{ n: string }[]>`
    SELECT DISTINCT trim(x) AS n FROM tasks,
      LATERAL unnest(regexp_split_to_array(coalesce(owner_name,'') || '/' || coalesce(reviewer_name,''), '\\s*[/,&+]\\s*')) AS x
    WHERE trim(x) <> ''`;
  for (const { n } of rows) {
    const k = first(n);
    if (seen.has(k)) continue;
    seen.add(k);
    const name = n.charAt(0).toUpperCase() + n.slice(1);
    out.push({ key: `name:${k}`, name });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
