import { NextResponse } from "next/server";
import { sendDigest } from "@/lib/digest";
import { autoStartClose } from "@/lib/periods";

export const dynamic = "force-dynamic";

// Called by Vercel Cron (see vercel.json). Vercel sends `Authorization: Bearer $CRON_SECRET`.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    await autoStartClose().catch((e) => console.error("auto-start failed", e)); // opens the new month's close on the 1st
    const result = await sendDigest();
    return NextResponse.json(result, { status: result.ok ? 200 : 502 });
  } catch (e: any) {
    console.error(e);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
