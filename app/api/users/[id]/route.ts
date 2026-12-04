import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { handleError, unauthorized } from "@/lib/http";
import { checkAdmin } from "@/lib/permissions";
import { appUrl } from "@/lib/slack";
import { updateMember } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) return unauthorized();
  try {
    checkAdmin(me);
    const { id } = await params;
    const { token } = await updateMember(me.id, Number(id), await req.json());
    return NextResponse.json({ ok: true, inviteUrl: token ? `${appUrl(req)}/invite/${token}` : null });
  } catch (e) {
    return handleError(e);
  }
}
