import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getAuth } from "@/lib/auth";
import { DEFAULT_TIMEZONE } from "@/lib/dates";
import { isAdminRole } from "@/lib/roles";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  timezone: string;
  isAdmin: boolean;
};

/** The validated session for this request, or null. Deduplicated per request. */
export const getSession = cache(async () => {
  const requestHeaders = await headers();
  return getAuth().api.getSession({ headers: requestHeaders });
});

/** The signed-in user, or null. For Route Handlers that answer 401 instead of redirecting. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await getSession();
  if (!session) return null;

  const { id, name, email, image, timezone, role } = session.user;
  return {
    id,
    name,
    email,
    image: image ?? null,
    timezone: timezone ?? DEFAULT_TIMEZONE,
    isAdmin: isAdminRole(role),
  };
});

/**
 * Every page section, Server Action and Route Handler that touches user data
 * calls this, so authorization never depends on the proxy's optimistic check.
 */
export const requireUser = cache(async (): Promise<CurrentUser> => {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
});
