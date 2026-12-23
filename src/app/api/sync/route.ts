import { isSameOrigin } from "@/lib/origin";
import { getCurrentUser } from "@/lib/session";
import { syncRequestSchema } from "@/lib/sync";
import { applyQueuedChanges } from "@/lib/work-log-changes";

/** Changes made while offline, sent once the browser is back online. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sign in again to sync your changes." }, { status: 401 });
  if (!isSameOrigin(request)) return Response.json({ error: "Forbidden" }, { status: 403 });

  const parsed = syncRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Those changes couldn't be read." }, { status: 400 });

  return Response.json({ outcomes: await applyQueuedChanges(user, parsed.data.changes) });
}
