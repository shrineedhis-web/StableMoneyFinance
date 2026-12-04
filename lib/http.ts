import { NextResponse } from "next/server";
import { ValidationError } from "./tasks";

export function handleError(e: unknown) {
  if (e instanceof ValidationError) return NextResponse.json({ error: e.message }, { status: 400 });
  console.error(e);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}
