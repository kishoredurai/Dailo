const codeOf = (value: unknown) =>
  typeof value === "object" && value !== null && "code" in value ? (value as { code: unknown }).code : undefined;

/** True for Postgres unique-constraint violations, whether or not Drizzle wrapped the driver error. */
export function isUniqueViolation(error: unknown): boolean {
  return codeOf(error) === "23505" || (error instanceof Error && codeOf(error.cause) === "23505");
}
