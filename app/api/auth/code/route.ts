import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { peopleOptions } from "@/lib/people";
import { seedOnce } from "@/lib/seed";
import { SESSION_COOKIE, signSession } from "@/lib/session";
import { claimTasksByName } from "@/lib/tasks";

export const dynamic = "force-dynamic";

function codeOk(code: unknown) {
  const expected = process.env.TEAM_CODE;
  if (!expected || typeof code !== "string") return false;
  const a = Buffer.from(code.trim().toLowerCase());
  const b = Buffer.from(expected.trim().toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Simple team sign-in.
 *  { step: "check", code }                 -> list of names to pick from
 *  { step: "login", code, person, name? }  -> signs you in (stays signed in for 90 days)
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (!process.env.TEAM_CODE) return NextResponse.json({ error: "Team code sign-in isn't set up yet (TEAM_CODE)." }, { status: 400 });
  if (!codeOk(body.code)) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return NextResponse.json({ error: "That team code isn't right. Ask your finance lead for it." }, { status: 401 });
  }
  await seedOnce();
  const people = await peopleOptions();
  if (body.step === "check") return NextResponse.json({ people });

  let uid: string;
  let name: string;
  const picked = people.find((p) => p.key === body.person);
  if (picked) {
    uid = picked.key;
    name = picked.name;
  } else {
    name = String(body.name ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
    if (name.length < 2) return NextResponse.json({ error: "Please pick or type your name." }, { status: 400 });
    uid = `name:${name.split(" ")[0].toLowerCase()}`;
  }
  if (!uid.startsWith("name:")) await claimTasksByName(uid, name).catch(() => {});

  const token = await signSession({ uid, name, team: "code" });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 90 * 86400, path: "/" });
  return res;
}
