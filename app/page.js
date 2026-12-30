import { redirect } from "next/navigation";
import { getCurrentUser, hasUsers } from "../lib/auth";

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect((await hasUsers()) ? "/login" : "/setup");
  redirect("/devices/list?type=phone");
}

export const dynamic = "force-dynamic";
