import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/session";

export default async function PortalRootPage() {
  await requireAuth();
  redirect("/erp/dashboard");
}
