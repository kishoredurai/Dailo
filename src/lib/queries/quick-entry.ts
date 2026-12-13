import "server-only";
import { listActiveProjects, type ProjectSummary } from "@/lib/queries/projects";
import { requireUser } from "@/lib/session";

export type QuickEntryData = { timezone: string; projects: ProjectSummary[] };

export async function getQuickEntryData(): Promise<QuickEntryData> {
  const user = await requireUser();
  return { timezone: user.timezone, projects: await listActiveProjects(user.id) };
}
