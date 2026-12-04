import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { appUrl } from "@/lib/slack";
import { SESSION_COOKIE, signSession } from "@/lib/session";
import { claimTasksByName } from "@/lib/tasks";

// Step 2: exchange the code, check the person belongs to our workspace, set the session cookie.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const base = appUrl(req);
  const fail = (why: string) => NextResponse.redirect(`${base}/login?error=${encodeURIComponent(why)}`);

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const jar = await cookies();
  if (!code || !state || state !== jar.get("ft_oauth_state")?.value) return fail("Sign-in expired, please try again.");

  const tokenRes = await fetch("https://slack.com/api/openid.connect.token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.SLACK_CLIENT_ID!,
      client_secret: process.env.SLACK_CLIENT_SECRET!,
      code,
      redirect_uri: `${base}/api/auth/slack/callback`,
    }),
  }).then((r) => r.json());
  if (!tokenRes.ok) return fail(`Slack sign-in failed: ${tokenRes.error}`);

  const info = await fetch("https://slack.com/api/openid.connect.userInfo", {
    headers: { Authorization: `Bearer ${tokenRes.access_token}` },
  }).then((r) => r.json());
  if (!info.ok) return fail(`Slack sign-in failed: ${info.error}`);

  const team = info["https://slack.com/team_id"];
  if (process.env.SLACK_TEAM_ID && team !== process.env.SLACK_TEAM_ID) {
    return fail("This tracker is only for members of the finance Slack workspace.");
  }

  const uid = info["https://slack.com/user_id"] ?? info.sub;
  await claimTasksByName(uid, info.name ?? "").catch((e) => console.error("claim failed", e));
  const token = await signSession({ uid, name: info.name, team });
  const res = NextResponse.redirect(`${base}/`);
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 30 * 86400, path: "/" });
  res.cookies.delete("ft_oauth_state");
  return res;
}
