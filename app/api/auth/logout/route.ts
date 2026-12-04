import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/session";
import { appUrl } from "@/lib/slack";

export async function POST(req: Request) {
  const res = NextResponse.redirect(`${appUrl(req)}/login`, 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
