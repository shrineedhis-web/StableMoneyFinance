import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, authDisabled, readSession } from "@/lib/session";

// Pages anyone can open: sign-in, invite links, and the webhooks (Slack signs its requests; cron uses CRON_SECRET).
// Everything else needs a valid session; API routes also re-check the account in the database.
const PUBLIC = [/^\/login/, /^\/invite\//, /^\/api\/auth\/(login|invite|logout)/, /^\/api\/slack\//, /^\/api\/cron\//, /^\/_next\//, /^\/favicon/, /^\/icon/, /^\/brand\//];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((r) => r.test(pathname)) || authDisabled()) return NextResponse.next();
  const session = await readSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
