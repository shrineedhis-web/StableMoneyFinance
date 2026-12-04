import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { handleError } from "@/lib/http";
import { deleteTask, getTask, taskHistory, updateTask } from "@/lib/tasks";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const task = await getTask(Number(id));
    if (!task) return NextResponse.json({ error: "Task not found" }, { status: 404 });
    return NextResponse.json({ task, events: await taskHistory(task.id) });
  } catch (e) {
    return handleError(e);
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  try {
    const { id } = await params;
    const task = await updateTask(Number(id), await req.json(), { id: me.uid, name: me.name }, "web");
    return NextResponse.json({ task });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  try {
    const { id } = await params;
    await deleteTask(Number(id), { id: me.uid, name: me.name });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
