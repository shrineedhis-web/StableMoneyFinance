import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { handleError, unauthorized } from "@/lib/http";
import { createTask, listTasksForPeriod, recentEvents } from "@/lib/tasks";
import { autoStartClose, currentPeriod, listPeriods } from "@/lib/periods";
import { prepareCreate } from "@/lib/permissions";
import { today } from "@/lib/dates";
import { seedOnce } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await currentUser();
  if (!me) return unauthorized();
  try {
    await seedOnce();
    await autoStartClose().catch((e) => console.error("auto-start failed", e));
    const periods = await listPeriods();
    const asked = new URL(req.url).searchParams.get("period");
    const period = asked && periods.includes(asked) ? asked : await currentPeriod();
    const [tasks, events] = await Promise.all([listTasksForPeriod(period), recentEvents(30)]);
    return NextResponse.json({ tasks, events, today: today(), period, periods });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(req: Request) {
  const me = await currentUser();
  if (!me) return unauthorized();
  try {
    const input = prepareCreate(me, await req.json());
    const task = await createTask(input, { id: me.slackId ?? undefined, name: me.name }, "web");
    return NextResponse.json({ task }, { status: 201 });
  } catch (e) {
    return handleError(e);
  }
}
