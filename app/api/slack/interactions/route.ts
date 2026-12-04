import { NextResponse } from "next/server";
import { memberName, slackEmail, verifySlack } from "@/lib/slack";
import { ForbiddenError, checkUpdate, prepareCreate } from "@/lib/permissions";
import { userForSlack } from "@/lib/users";
import { NOT_REGISTERED } from "@/lib/commands";
import { createTask, getTask, updateTask, ValidationError } from "@/lib/tasks";

export const dynamic = "force-dynamic";

async function respond(url: string | undefined, text: string) {
  if (!url) return;
  await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ response_type: "ephemeral", replace_original: false, text }),
  }).catch(() => {});
}

// Buttons in Slack messages (e.g. "✓ Done" in the daily digest) and the /task modal.
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySlack(req, raw)) return new NextResponse("Invalid signature", { status: 401 });
  const payload = JSON.parse(new URLSearchParams(raw).get("payload") ?? "{}");
  const user = { id: payload.user?.id, name: await memberName(payload.user?.id, payload.user?.name) };
  const appUser = payload.user?.id ? await userForSlack(payload.user.id, await slackEmail(payload.user.id)).catch(() => null) : null;
  if (appUser) user.name = appUser.name;

  if (payload.type === "block_actions") {
    for (const a of payload.actions ?? []) {
      const id = Number(a.value);
      try {
        if (!appUser) throw new ForbiddenError(NOT_REGISTERED);
        const task = await getTask(id);
        if (!task) throw new ValidationError(`Task #${id} not found`);
        if (a.action_id === "task_done") {
          checkUpdate(appUser, task, { status: "done" });
          const t = await updateTask(id, { status: "done" }, user, "slack");
          await respond(payload.response_url, `✅ #${t.id} ${t.title} marked done`);
        } else if (a.action_id === "task_start") {
          checkUpdate(appUser, task, { status: "in_progress" });
          const t = await updateTask(id, { status: "in_progress" }, user, "slack");
          await respond(payload.response_url, `▶️ #${t.id} ${t.title} is now In progress`);
        }
      } catch (e: any) {
        await respond(payload.response_url, `⚠️ ${e instanceof ValidationError || e instanceof ForbiddenError ? e.message : "Couldn't update that task."}`);
      }
    }
    return new NextResponse(null, { status: 200 });
  }

  if (payload.type === "view_submission" && payload.view?.callback_id === "new_task") {
    const v = payload.view.state.values;
    const ownerId: string | undefined = v.owner?.v?.selected_user ?? undefined;
    try {
      if (!appUser) throw new ForbiddenError(NOT_REGISTERED);
      const input = prepareCreate(appUser, {
          title: v.title?.v?.value ?? "",
          owner_id: ownerId ?? null,
          owner_name: ownerId ? await memberName(ownerId) : null,
          due_date: v.due?.v?.selected_date ?? null,
          priority: v.priority?.v?.selected_option?.value ?? "medium",
          category: v.category?.v?.selected_option?.value ?? "Other",
          notes: v.notes?.v?.value ?? null,
      });
      await createTask(appUser.role === "admin" ? input : { ...input, owner_id: user.id ?? null }, user, "slack");
      return NextResponse.json({ response_action: "clear" });
    } catch (e: any) {
      return NextResponse.json({ response_action: "errors", errors: { [e instanceof ForbiddenError && /yourself/.test(e.message) ? "owner" : "title"]: e instanceof ValidationError || e instanceof ForbiddenError ? e.message : "Couldn't save, please try again." } });
    }
  }

  return new NextResponse(null, { status: 200 });
}
