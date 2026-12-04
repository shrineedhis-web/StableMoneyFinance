import { NextResponse } from "next/server";
import { verifySlack, memberName, slackEmail } from "@/lib/slack";
import { runCommand } from "@/lib/commands";
import { ValidationError, claimTasksByName } from "@/lib/tasks";
import { ForbiddenError } from "@/lib/permissions";
import { userForSlack } from "@/lib/users";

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
  // Which tracker account is this Slack user? (by linked Slack ID, else by their Slack email)
  const appUser = userId ? await userForSlack(userId, await slackEmail(userId)).catch(() => null) : null;
  if (appUser) {
    user.name = appUser.name;
    if (userId) await claimTasksByName(userId, appUser.name).catch(() => {});
  }
  try {
    const out = await runCommand(p.get("text") ?? "", user, p.get("trigger_id") ?? undefined, appUser);
    return out ? NextResponse.json(out) : new NextResponse(null, { status: 200 });
  } catch (e: any) {
    const known = e instanceof ValidationError || e instanceof ForbiddenError;
    if (!known) console.error(e);
    return NextResponse.json({
      response_type: "ephemeral",
      text: known ? `${e instanceof ForbiddenError ? "🔒" : "⚠️"} ${e.message}` : "⚠️ Something went wrong saving that. Please try again.",
    });
  }
}
