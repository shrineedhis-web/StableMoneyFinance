import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, authDisabled, readSession } from "@/lib/session";

// Everything requires a Slack sign-in except login, the Slack webhooks (signed by Slack)
// and the cron endpoint (protected by CRON_SECRET).
const PUBLIC = [/^\/login/, /^\/api\/auth\//, /^\/api\/slack\//, /^\/api\/cron\//, /^\/_next\//, /^\/favicon/];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((r) => r.test(pathname)) || authDisabled()) return NextResponse.next();
  const session = await readSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
