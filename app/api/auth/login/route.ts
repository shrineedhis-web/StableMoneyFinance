import { NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/auth";
import { handleError } from "@/lib/http";
import { login } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { email, password } = await req.json();
    const { user, sv } = await login(String(email ?? ""), String(password ?? ""));
    return setSessionCookie(NextResponse.json({ ok: true }), user, sv);
  } catch (e) {
    await new Promise((r) => setTimeout(r, 400)); // slow down guessing
    return handleError(e);
  }
}
