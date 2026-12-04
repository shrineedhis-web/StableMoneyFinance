import { NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/auth";
import { handleError } from "@/lib/http";
import { acceptInvite, claimByName } from "@/lib/users-claim";

export const dynamic = "force-dynamic";

// Set your password from an invite / reset link, then you're signed in.
export async function POST(req: Request) {
  try {
    const { token, password } = await req.json();
    const { user, sv } = await acceptInvite(String(token ?? ""), String(password ?? ""));
    await claimByName(user);
    return setSessionCookie(NextResponse.json({ ok: true }), user, sv);
  } catch (e) {
    return handleError(e);
  }
}
