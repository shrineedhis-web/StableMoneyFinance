import { NextResponse } from "next/server";
import { currentUser, setSessionCookie } from "@/lib/auth";
import { handleError, unauthorized } from "@/lib/http";
import { changePassword } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const me = await currentUser();
  if (!me) return unauthorized();
  try {
    const { current, next } = await req.json();
    const { user, sv } = await changePassword(me.id, String(current ?? ""), String(next ?? ""));
    // other devices are signed out; this one stays signed in
    return setSessionCookie(NextResponse.json({ ok: true }), user, sv);
  } catch (e) {
    return handleError(e);
  }
}
