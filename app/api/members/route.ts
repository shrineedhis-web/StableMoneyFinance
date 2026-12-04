import { NextResponse } from "next/server";
import { listMembers } from "@/lib/slack";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ members: await listMembers() });
  } catch {
    return NextResponse.json({ members: [] });
  }
}
