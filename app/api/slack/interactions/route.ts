import { NextResponse } from "next/server";
import { memberName, verifySlack } from "@/lib/slack";
import { createTask, updateTask, ValidationError } from "@/lib/tasks";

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

  if (payload.type === "block_actions") {
    for (const a of payload.actions ?? []) {
      const id = Number(a.value);
      try {
        if (a.action_id === "task_done") {
          const t = await updateTask(id, { status: "done" }, user, "slack");
          await respond(payload.response_url, `✅ #${t.id} ${t.title} marked done`);
        } else if (a.action_id === "task_start") {
          const t = await updateTask(id, { status: "in_progress" }, user, "slack");
          await respond(payload.response_url, `▶️ #${t.id} ${t.title} is now In progress`);
        }
      } catch (e: any) {
        await respond(payload.response_url, `⚠️ ${e instanceof ValidationError ? e.message : "Couldn't update that task."}`);
      }
    }
    return new NextResponse(null, { status: 200 });
  }

  if (payload.type === "view_submission" && payload.view?.callback_id === "new_task") {
    const v = payload.view.state.values;
    const ownerId: string | undefined = v.owner?.v?.selected_user ?? undefined;
    try {
      await createTask(
        {
          title: v.title?.v?.value ?? "",
          owner_id: ownerId ?? null,
          owner_name: ownerId ? await memberName(ownerId) : null,
          due_date: v.due?.v?.selected_date ?? null,
          priority: v.priority?.v?.selected_option?.value ?? "medium",
          category: v.category?.v?.selected_option?.value ?? "Other",
          notes: v.notes?.v?.value ?? null,
        },
        user,
        "slack"
      );
      return NextResponse.json({ response_action: "clear" });
    } catch (e: any) {
      return NextResponse.json({ response_action: "errors", errors: { title: e instanceof ValidationError ? e.message : "Couldn't save, please try again." } });
    }
  }

  return new NextResponse(null, { status: 200 });
}
