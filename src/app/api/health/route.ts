import { connection } from "next/server";

/** Liveness probe. It leaves the database out, so an outage there doesn't get the server restarted. */
export async function GET() {
  await connection();
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
