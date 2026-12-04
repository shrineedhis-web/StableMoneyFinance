import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { handleError } from "@/lib/http";
import { createTask, listTasks, recentEvents } from "@/lib/tasks";
import { today } from "@/lib/dates";
import { seedOnce } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function GET() {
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
  if (!me) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  try {
    const body = await req.json();
    const task = await createTask(body, { id: me.uid, name: me.name }, "web");
    return NextResponse.json({ task }, { status: 201 });
  } catch (e) {
    return handleError(e);
  }
}
