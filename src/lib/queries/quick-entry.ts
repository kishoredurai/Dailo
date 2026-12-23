import "server-only";
import { listActiveProjects, type ProjectSummary } from "@/lib/queries/projects";
import { requireUser } from "@/lib/session";

/** Changes kept on the device while offline are filed under `userId`, so another account never sends them. */
export type QuickEntryData = { userId: string; timezone: string; projects: ProjectSummary[] };

export async function getQuickEntryData(): Promise<QuickEntryData> {
  const user = await requireUser();
  return { userId: user.id, timezone: user.timezone, projects: await listActiveProjects(user.id) };
}
