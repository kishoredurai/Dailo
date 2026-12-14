/**
 * The tokens you can type while writing an entry:
 *
 *   @handle   picks a project (exact handle, or an unambiguous prefix)
 *   #duration adds time: a number of hours (5, 0.5, 1.5h), or 45m, 1h30m, 1:30.
 *             Numbers over 24, like issue references (#123), stay in the text
 */
import { MAX_DURATION_MINUTES } from "@/lib/duration";
import { projectSlug } from "@/lib/projects";

export type QuickEntryProject = { id: string; name: string; colorHex: string };

export const HANDLE_RE = /^[\p{L}\p{M}\p{N}_-]+$/u;
export const TRAILING_PUNCTUATION_RE = /[.,;:!?)]+$/;

/** Minutes for a number of hours ("5", "0.5", "1.5h") or a duration like "45m", "1h30m" or "1:30"; null if invalid. */
export function parseDuration(raw: string): number | null {
  const value = raw.trim().toLowerCase().replace(",", ".");
  let minutes: number;
  let match: RegExpMatchArray | null;

  if ((match = value.match(/^(\d{1,2}):([0-5]\d)$/))) {
    minutes = Number(match[1]) * 60 + Number(match[2]);
  } else if ((match = value.match(/^(\d+(?:\.\d+)?|\.\d+)(?:h|hr|hrs|hour|hours)?$/))) {
    minutes = Math.round(Number(match[1]) * 60);
  } else if ((match = value.match(/^(\d+)(?:m|min|mins|minute|minutes)$/))) {
    minutes = Number(match[1]);
  } else if ((match = value.match(/^(\d+)(?:h|hr|hrs)(\d{1,2})(?:m|min|mins)?$/))) {
    if (Number(match[2]) >= 60) return null;
    minutes = Number(match[1]) * 60 + Number(match[2]);
  } else {
    return null;
  }

  return minutes >= 1 && minutes <= MAX_DURATION_MINUTES ? minutes : null;
}

const compact = (handle: string) => handle.replaceAll("-", "");

/** Resolves "@client-portal", "@clientportal" or an unambiguous prefix like "@client". */
export function matchProject<T extends QuickEntryProject>(handle: string, projects: readonly T[]): T | null {
  const needle = projectSlug(handle);
  if (!needle) return null;
  const candidates = projects.map((project) => ({ project, slug: projectSlug(project.name) }));

  const exact = candidates.find(({ slug }) => slug === needle || compact(slug) === compact(needle));
  if (exact) return exact.project;

  const prefixed = candidates.filter(
    ({ slug }) => slug.startsWith(needle) || compact(slug).startsWith(compact(needle)),
  );
  return prefixed.length === 1 ? prefixed[0].project : null;
}

/** Projects whose handle starts with (then contains) the query, best matches first. */
export function suggestProjects<T extends QuickEntryProject>(query: string, projects: readonly T[], limit = 6): T[] {
  const needle = compact(projectSlug(query));
  const scored = projects
    .map((project) => {
      const slug = compact(projectSlug(project.name));
      const score = !needle ? 1 : slug.startsWith(needle) ? 0 : slug.includes(needle) ? 1 : -1;
      return { project, score };
    })
    .filter(({ score }) => score >= 0);
  return scored
    .sort((a, b) => a.score - b.score || a.project.name.localeCompare(b.project.name))
    .slice(0, limit)
    .map(({ project }) => project);
}
