import { NextResponse } from "next/server";
import { verifySlack, memberName } from "@/lib/slack";
import { runCommand } from "@/lib/commands";
import { ValidationError, claimTasksByName } from "@/lib/tasks";

export const dynamic = "force-dynamic";

// Slack slash command: /task ...
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySlack(req, raw)) return new NextResponse("Invalid signature", { status: 401 });
  const p = new URLSearchParams(raw);

  if (process.env.SLACK_TEAM_ID && p.get("team_id") !== process.env.SLACK_TEAM_ID) {
    return NextResponse.json({ response_type: "ephemeral", text: "This command isn't available in this workspace." });
  }

  const userId = p.get("user_id") ?? undefined;
  const user = { id: userId, name: userId ? await memberName(userId, p.get("user_name") ?? undefined) : p.get("user_name") ?? "someone" };
  if (user.id) await claimTasksByName(user.id, user.name).catch(() => {});
  try {
    const out = await runCommand(p.get("text") ?? "", user, p.get("trigger_id") ?? undefined);
    return out ? NextResponse.json(out) : new NextResponse(null, { status: 200 });
  } catch (e: any) {
    if (!(e instanceof ValidationError)) console.error(e);
    return NextResponse.json({
      response_type: "ephemeral",
      text: e instanceof ValidationError ? `⚠️ ${e.message}` : "⚠️ Something went wrong saving that. Please try again.",
    });
  }
}
