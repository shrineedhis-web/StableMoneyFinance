import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { handleError, unauthorized } from "@/lib/http";
import { deleteTask, getTask, taskHistory, updateTask, ValidationError } from "@/lib/tasks";
import { checkDelete, checkUpdate } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) return unauthorized();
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
  if (!me) return unauthorized();
  try {
    const { id } = await params;
    const task = await getTask(Number(id));
    if (!task) throw new ValidationError("Task not found");
    const patch = await req.json();
    checkUpdate(me, task, patch);
    const updated = await updateTask(task.id, patch, { id: me.slackId ?? undefined, name: me.name }, "web");
    return NextResponse.json({ task: updated });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) return unauthorized();
  try {
    checkDelete(me);
    const { id } = await params;
    await deleteTask(Number(id), { id: me.slackId ?? undefined, name: me.name });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
