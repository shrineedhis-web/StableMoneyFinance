import { NextResponse } from "next/server";
import { ValidationError } from "./tasks";
import { ForbiddenError } from "./permissions";
import { AuthError } from "./users";

export function handleError(e: unknown) {
  if (e instanceof ValidationError || e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: 400 });
  if (e instanceof ForbiddenError) return NextResponse.json({ error: e.message }, { status: 403 });
  console.error(e);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}

export const unauthorized = () => NextResponse.json({ error: "Please sign in again." }, { status: 401 });
