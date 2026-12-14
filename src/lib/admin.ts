import "server-only";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";

/** For admin pages and actions. Everyone else gets a 404, as if the page didn't exist. */
export async function requireAdmin() {
  const user = await requireUser();
  if (!user.isAdmin) notFound();
  return user;
}
