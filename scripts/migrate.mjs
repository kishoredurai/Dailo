// Applies pending migrations from drizzle/ and exits. The production image runs it before the app
// starts: the migrate service in docker-compose.prod.yml, or a Kubernetes Job or init container.
// Usage: node scripts/migrate.mjs (reads DATABASE_URL)
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

if (!process.env.DATABASE_URL) {
  console.error("[dailo] DATABASE_URL isn't set.");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL, { max: 2, prepare: false, onnotice: () => {} });
try {
  // Pods that start together take turns. The lock is held by a transaction on its own connection,
  // which unlike a session lock also works through transaction poolers.
  await sql.begin(async (lock) => {
    await lock`select pg_advisory_xact_lock(431131028591)`;
    await migrate(drizzle(sql), { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
  });
  console.info("[dailo] The database is up to date.");
} finally {
  await sql.end();
}
