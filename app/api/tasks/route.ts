import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { handleError, unauthorized } from "@/lib/http";
import { createTask, listTasks, recentEvents } from "@/lib/tasks";
import { prepareCreate } from "@/lib/permissions";
import { today } from "@/lib/dates";
import { seedOnce } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await currentUser();
  if (!me) return unauthorized();
  try {
    await seedOnce();
    const [tasks, events] = await Promise.all([listTasks(), recentEvents(30)]);
    return NextResponse.json({ tasks, events, today: today() });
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
