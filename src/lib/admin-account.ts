import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { accounts, sessions, users } from "@/db/schema";
import { type AdminConfig, readAdminConfig } from "@/lib/admin-config";

export type AdminSync = {
  userId: string;
  created: boolean;
  /** The admin's email before ADMIN_EMAIL changed. */
  movedFrom: string | null;
  demoted: string[];
};

/**
 * Makes the ADMIN_EMAIL account exist, be enabled and be the only admin. The admin signs in with
 * that email's Google account. Running it again changes nothing.
 */
export async function syncAdminAccount({ email, name }: AdminConfig): Promise<AdminSync> {
  return db.transaction(async (tx) => {
    const [owner] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
    // A new ADMIN_EMAIL moves the admin account and its entries, unless someone already signs in with that email.
    const admins = owner
      ? []
      : await tx.select({ id: users.id, email: users.email }).from(users).where(eq(users.role, "admin"));
    const moved = admins.length === 1 ? admins[0] : null;
    const existingId = owner?.id ?? moved?.id;

    // Its email counts as verified, so a Google account with the same email can link to it.
    const [admin] = existingId
      ? await tx
          .update(users)
          .set({ email, role: "admin", emailVerified: true, banned: false, banReason: null, banExpires: null })
          .where(eq(users.id, existingId))
          .returning({ id: users.id })
      : await tx.insert(users).values({ email, name, emailVerified: true, role: "admin" }).returning({ id: users.id });

    // The account belongs to the new email now, so whoever signed in to it before can't anymore.
    if (moved) {
      await tx.delete(accounts).where(eq(accounts.userId, admin.id));
      await tx.delete(sessions).where(eq(sessions.userId, admin.id));
    }

    const demoted = await tx
      .update(users)
      .set({ role: "user" })
      .where(and(eq(users.role, "admin"), ne(users.id, admin.id)))
      .returning({ email: users.email });

    return {
      userId: admin.id,
      created: !existingId,
      movedFrom: moved?.email ?? null,
      demoted: demoted.map((row) => row.email),
    };
  });
}

/** Runs when the server starts. Problems are logged rather than thrown, so the app still starts. */
export async function setUpAdminAccount() {
  const result = readAdminConfig();
  if (!result.ok) {
    console.warn(`[dailo] ${result.reason}`);
    return;
  }
  for (const warning of result.warnings) console.warn(`[dailo] ${warning}`);

  try {
    const sync = await syncAdminAccount(result.config);
    const { email } = result.config;
    if (sync.created) console.info(`[dailo] Created the admin account ${email}. Sign in to it with that email's Google account.`);
    if (sync.movedFrom) {
      console.info(`[dailo] The admin account moved from ${sync.movedFrom} to ${email}, which signs in to it with Google now.`);
    }
    for (const demotedEmail of sync.demoted) console.info(`[dailo] ${demotedEmail} is no longer an admin: only ADMIN_EMAIL is.`);
  } catch (error) {
    console.error("[dailo] Couldn't set up the admin account:", error);
  }
}
