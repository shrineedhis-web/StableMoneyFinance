import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { handleError, unauthorized } from "@/lib/http";
import { checkAdmin } from "@/lib/permissions";
import { appUrl } from "@/lib/slack";
import { addMember, listTeam } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await currentUser();
  if (!me) return unauthorized();
  try {
    checkAdmin(me);
    return NextResponse.json({ team: await listTeam() });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(req: Request) {
  const me = await currentUser();
  if (!me) return unauthorized();
  try {
    checkAdmin(me);
    const { user, token } = await addMember(await req.json());
    return NextResponse.json({ user, inviteUrl: `${appUrl(req)}/invite/${token}` }, { status: 201 });
  } catch (e) {
    return handleError(e);
  }
}
