import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import TeamAdmin from "@/components/TeamAdmin";

export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const me = await currentUser();
  if (!me) redirect("/login");
  if (me.role !== "admin") redirect("/");
  return <TeamAdmin meId={me.id} meName={me.name} />;
}
