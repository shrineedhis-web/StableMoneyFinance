import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE, authDisabled, readSession, signSession } from "./session";
import { userForSession, type AppUser } from "./users";

/** The signed-in person, re-checked against the database on every request. */
export async function currentUser(): Promise<AppUser | null> {
  if (authDisabled()) {
    return { id: 0, name: process.env.DEV_USER_NAME || "Dev Admin", email: "dev@localhost", role: "admin", slackId: process.env.DEV_USER_ID || null };
  }
  const jar = await cookies();
  const s = await readSession(jar.get(SESSION_COOKIE)?.value);
  if (!s) return null;
  return userForSession(Number(s.uid), s.sv);
}

export async function setSessionCookie(res: NextResponse, user: AppUser, sv: number) {
  const token = await signSession({ uid: String(user.id), name: user.name, team: "app", sv }, 30);
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && !process.env.ALLOW_INSECURE_COOKIE,
    sameSite: "lax",
    maxAge: 30 * 86400,
    path: "/",
  });
  return res;
}
