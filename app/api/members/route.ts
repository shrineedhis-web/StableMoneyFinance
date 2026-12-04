import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { unauthorized } from "@/lib/http";
import { listMembers } from "@/lib/slack";
import { listTeam } from "@/lib/users";

export const dynamic = "force-dynamic";

/** People who can own or review tasks: tracker accounts + Slack members (if Slack is connected). */
export async function GET() {
  const me = await currentUser();
  if (!me) return unauthorized();
  const out: { id: string; name: string }[] = [];
  const seen = new Set<string>();
  const first = (n: string) => n.trim().split(/\s+/)[0].toLowerCase();
  for (const u of await listTeam().catch(() => [])) {
    if (!u.active) continue;
    seen.add(first(u.name));
    out.push({ id: u.slackId ?? `user:${u.id}`, name: u.name });
  }
  for (const m of await listMembers().catch(() => [])) {
    if (seen.has(first(m.name))) continue;
    seen.add(first(m.name));
    out.push({ id: m.id, name: m.name });
  }
  return NextResponse.json({ members: out.sort((a, b) => a.name.localeCompare(b.name)) });
}
