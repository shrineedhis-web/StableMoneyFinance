import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { handleError, unauthorized } from "@/lib/http";
import { checkAdmin } from "@/lib/permissions";
import { periodLabel, startPeriod } from "@/lib/periods";
import { ValidationError } from "@/lib/tasks";

export const dynamic = "force-dynamic";

// Admins: start a month's close now (copies repeating tasks from the last close).
export async function POST(req: Request) {
  const me = await currentUser();
  if (!me) return unauthorized();
  try {
    checkAdmin(me);
    const { period } = await req.json();
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(period ?? ""))) throw new ValidationError("Pick a month to start.");
    const r = await startPeriod(period, me.name);
    if (r.existed) throw new ValidationError(`The ${periodLabel(period)} close has already started.`);
    if (!r.created) throw new ValidationError("There are no repeating tasks to copy yet.");
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    return handleError(e);
  }
}
