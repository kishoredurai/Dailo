import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { userAvatars } from "@/db/schema";
import { getCurrentUser } from "@/lib/session";

const notFound = () => new Response(null, { status: 404 });

/** Photos uploaded on the Profile page. People see their own, and admins see everyone's on the Users page. */
export async function GET(_request: Request, ctx: RouteContext<"/api/avatars/[userId]">) {
  const viewer = await getCurrentUser();
  if (!viewer) return new Response(null, { status: 401 });
  const { userId } = await ctx.params;
  if (!z.uuid().safeParse(userId).success || (userId !== viewer.id && !viewer.isAdmin)) return notFound();

  const [avatar] = await db
    .select({ contentType: userAvatars.contentType, data: userAvatars.data })
    .from(userAvatars)
    .where(eq(userAvatars.userId, userId));
  if (!avatar) return notFound();

  return new Response(new Uint8Array(avatar.data), {
    headers: {
      "content-type": avatar.contentType,
      // Every upload gets a new ?v= in users.image, so a cached copy is never stale.
      "cache-control": "private, max-age=31536000, immutable",
      "content-security-policy": "default-src 'none'",
    },
  });
}
