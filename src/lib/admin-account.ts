import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { accounts, users } from "@/db/schema";
import { type AdminConfig, readAdminConfig } from "@/lib/admin-config";

export type AdminSync = {
  userId: string;
  created: boolean;
  /** The admin's email before ADMIN_EMAIL changed. */
  movedFrom: string | null;
  passwordSet: boolean;
  demoted: string[];
};

/**
 * Makes the ADMIN_EMAIL account exist, be enabled and be the only admin, and puts back the
 * ADMIN_PASSWORD_HASH password if it was changed. Running it again changes nothing.
 */
export async function syncAdminAccount({ email, name, passwordHash }: AdminConfig): Promise<AdminSync> {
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

    const demoted = await tx
      .update(users)
      .set({ role: "user" })
      .where(and(eq(users.role, "admin"), ne(users.id, admin.id)))
      .returning({ email: users.email });

    let passwordSet = false;
    if (passwordHash) {
      const [credential] = await tx
        .select({ id: accounts.id, password: accounts.password })
        .from(accounts)
        .where(and(eq(accounts.userId, admin.id), eq(accounts.providerId, "credential")));
      if (!credential) {
        await tx.insert(accounts).values({ userId: admin.id, providerId: "credential", accountId: admin.id, password: passwordHash });
        passwordSet = true;
      } else if (credential.password !== passwordHash) {
        await tx.update(accounts).set({ password: passwordHash }).where(eq(accounts.id, credential.id));
        passwordSet = true;
      }
    }

    return {
      userId: admin.id,
      created: !existingId,
      movedFrom: moved?.email ?? null,
      passwordSet,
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
    if (sync.created) console.info(`[dailo] Created the admin account ${result.config.email}.`);
    if (sync.movedFrom) console.info(`[dailo] The admin account moved from ${sync.movedFrom} to ${result.config.email}.`);
    if (sync.passwordSet && !sync.created) console.info("[dailo] Set the admin password from ADMIN_PASSWORD_HASH.");
    for (const email of sync.demoted) console.info(`[dailo] ${email} is no longer an admin: only ADMIN_EMAIL is.`);
  } catch (error) {
    console.error("[dailo] Couldn't set up the admin account:", error);
  }
}
