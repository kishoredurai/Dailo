export const ROLES = ["user", "admin"] as const;
export type Role = (typeof ROLES)[number];

/** Better Auth keeps several roles in one comma-separated string. */
export function isAdminRole(role: string | null | undefined): boolean {
  return role?.split(",").includes("admin") ?? false;
}
