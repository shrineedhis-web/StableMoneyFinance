import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import Dashboard from "@/components/Dashboard";
import { CATEGORIES } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function Page() {
  const me = await currentUser();
  if (!me) redirect("/login");
  return <Dashboard me={{ id: me.uid, name: me.name }} categories={[...CATEGORIES]} />;
}
