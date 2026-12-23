import { InboxIcon } from "lucide-react";
import { relativeDayLabel } from "@/lib/dates";
import type { PendingChange } from "@/lib/outbox";
import type { DayLogProject } from "@/lib/work-logs";

export const projectName = (project: DayLogProject | null) => project?.name ?? "General";

export const dayLabel = (date: string, today: string | null) => (today ? relativeDayLabel(date, today) : date);

/** A project's colour, or an inbox for work without a project, as on entry cards. */
export function ProjectMark({ project }: { project: DayLogProject | null }) {
  return project ? (
    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: project.colorHex }} />
  ) : (
    <InboxIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
  );
}

/** The first line of an entry's text, without its list marker. */
function firstLine(content: string) {
  for (const line of content.split("\n")) {
    const text = line.replace(/^\s*(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?/, "").trim();
    if (text) return text;
  }
  return "";
}

/** A few words on what a change does, with the day, project and text it's about. */
export function describeChange(change: PendingChange) {
  switch (change.kind) {
    case "add": {
      const name = projectName(change.project);
      return {
        title: change.into ? `Added to ${name}` : `New ${name} entry`,
        date: change.workDate,
        project: change.project,
        excerpt: firstLine(change.content),
      };
    }
    case "edit": {
      const name = projectName(change.next.project);
      return {
        title: change.next.workDate === change.base.workDate ? `Edited ${name}` : `Moved ${name}`,
        date: change.next.workDate,
        project: change.next.project,
        excerpt: firstLine(change.next.content),
      };
    }
    case "delete":
      return {
        title: `Deleted ${projectName(change.base.project)}`,
        date: change.base.workDate,
        project: change.base.project,
        excerpt: firstLine(change.base.content),
      };
  }
}
