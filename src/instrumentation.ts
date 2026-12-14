export async function register() {
  // Builds prerender pages without a database, so only a starting server sets up the admin.
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { setUpAdminAccount } = await import("@/lib/admin-account");
  await setUpAdminAccount();
}
