import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { handleError } from "@/lib/http";
import { importRows, parseSheet } from "@/lib/importer";
import { checkAdmin } from "@/lib/permissions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// POST { text, preview?: boolean } — text is rows copied from Excel/Google Sheets, header row included.
export async function POST(req: Request) {
  const me = await currentUser();
  if (!me) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  try {
    checkAdmin(me);
    const { text, preview, period } = await req.json();
    const parsed = parseSheet(String(text ?? ""));
    if (parsed.error) return NextResponse.json({ error: parsed.error }, { status: 400 });
    if (!parsed.rows.length) return NextResponse.json({ error: "No tasks found in what you pasted." }, { status: 400 });
    if (preview) return NextResponse.json(parsed);
    const result = await importRows(parsed.rows, { id: me.slackId ?? undefined, name: me.name }, { period: /^\d{4}-\d{2}$/.test(String(period ?? "")) ? period : undefined });
    return NextResponse.json({ ...result, warnings: parsed.warnings });
  } catch (e) {
    return handleError(e);
  }
}
