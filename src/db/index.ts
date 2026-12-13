import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { pgClient?: Sql };

// postgres() connects lazily, so importing this module never opens a connection by itself.
// prepare: false keeps it compatible with transaction poolers (Neon, Supabase, PgBouncer).
const client = globalForDb.pgClient ?? postgres(process.env.DATABASE_URL!, { prepare: false });

// Reuse one pool across hot reloads in development.
if (process.env.NODE_ENV !== "production") globalForDb.pgClient = client;

export const db = drizzle(client, { schema });

export type Database = typeof db;
