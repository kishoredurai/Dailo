/**
 * Integration tests truncate every table, so they get their own database:
 * TEST_DATABASE_URL if set, otherwise DATABASE_URL pointed at `dailo_test`.
 */
export function testDatabaseUrl(): string {
  const explicit = process.env.TEST_DATABASE_URL;
  const url = new URL(explicit ?? process.env.DATABASE_URL ?? "postgresql://dailo:dailo@localhost:5432/dailo");
  if (!explicit) url.pathname = "/dailo_test";

  const name = decodeURIComponent(url.pathname.slice(1));
  if (!name.endsWith("_test")) {
    throw new Error(`Refusing to run integration tests against "${name}": the database name must end in _test.`);
  }
  return url.toString();
}
