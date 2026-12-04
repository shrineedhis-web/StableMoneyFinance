import { NextResponse } from "next/server";
import { appUrl } from "@/lib/slack";

// Step 1 of "Sign in with Slack" (OpenID Connect)
export async function GET(req: Request) {
  const clientId = process.env.SLACK_CLIENT_ID;
  if (!clientId) return NextResponse.json({ error: "SLACK_CLIENT_ID is not set" }, { status: 500 });
  const state = crypto.randomUUID();
  const params = new URLSearchParams({
    response_type: "code",
    scope: "openid profile email",
    client_id: clientId,
    redirect_uri: `${appUrl(req)}/api/auth/slack/callback`,
    state,
    nonce: crypto.randomUUID(),
  });
  if (process.env.SLACK_TEAM_ID) params.set("team", process.env.SLACK_TEAM_ID);
  const res = NextResponse.redirect(`https://slack.com/openid/connect/authorize?${params}`);
  res.cookies.set("ft_oauth_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/" });
  return res;
}
