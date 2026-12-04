import { cookies } from "next/headers";
import { DEV_SESSION, SESSION_COOKIE, authDisabled, readSession, type Session } from "./session";

export async function currentUser(): Promise<Session | null> {
  if (authDisabled()) return DEV_SESSION;
  const jar = await cookies();
  return readSession(jar.get(SESSION_COOKIE)?.value);
}
