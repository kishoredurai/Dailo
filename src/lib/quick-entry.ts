/**
 * Parser for the quick entry box: "Fix invoice export @client-portal #1h30m !todo".
 *
 *   @handle   assigns a project (exact handle, or an unambiguous prefix)
 *   #duration logs time: 45m, 1h, 1.5h, 1h30m, 1h30, 1:30 (a unit is required,
 *             so issue references like #123 stay in the title)
 *   !status   !todo, !wip / !doing, !done
 *
 * Unrecognised tokens stay in the title untouched.
 */
import { projectSlug } from "@/lib/projects";
import { MAX_DURATION_MINUTES, type TaskStatus } from "@/lib/work-logs";

export type QuickEntryProject = { id: string; name: string; colorHex: string };

export type ParsedQuickEntry = {
  title: string;
  project: QuickEntryProject | null;
  durationMinutes: number | null;
  status: TaskStatus | null;
  unknownHandles: string[];
};

const STATUS_TOKENS: Record<string, TaskStatus> = {
  "!todo": "TODO",
  "!wip": "IN_PROGRESS",
  "!doing": "IN_PROGRESS",
  "!done": "DONE",
};

const HANDLE_RE = /^[\p{L}\p{M}\p{N}_-]+$/u;
const TRAILING_PUNCTUATION_RE = /[.,;:!?)]+$/;

/** Minutes for a duration like "45m", "1.5h", "1h30m", "1h30" or "1:30"; null if invalid. */
export function parseDuration(raw: string): number | null {
  const value = raw.trim().toLowerCase().replace(",", ".");
  let minutes: number;
  let match: RegExpMatchArray | null;

  if ((match = value.match(/^(\d{1,2}):([0-5]\d)$/))) {
    minutes = Number(match[1]) * 60 + Number(match[2]);
  } else if ((match = value.match(/^(\d+(?:\.\d+)?)(?:h|hr|hrs|hour|hours)$/))) {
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

export function parseQuickEntry(input: string, projects: readonly QuickEntryProject[]): ParsedQuickEntry {
  const titleWords: string[] = [];
  const unknownHandles: string[] = [];
  let project: QuickEntryProject | null = null;
  let durationMinutes: number | null = null;
  let status: TaskStatus | null = null;

  for (const word of input.split(/\s+/).filter(Boolean)) {
    const bare = word.replace(TRAILING_PUNCTUATION_RE, "");

    if (bare.startsWith("@") && HANDLE_RE.test(bare.slice(1))) {
      const handle = bare.slice(1);
      const match = matchProject(handle, projects);
      if (match && !project) {
        project = match;
        continue;
      }
      if (!match) unknownHandles.push(handle);
    } else if (bare.startsWith("#") && durationMinutes === null) {
      const minutes = parseDuration(bare.slice(1));
      if (minutes !== null) {
        durationMinutes = minutes;
        continue;
      }
    } else if (status === null && STATUS_TOKENS[word.toLowerCase()]) {
      status = STATUS_TOKENS[word.toLowerCase()];
      continue;
    }

    titleWords.push(word);
  }

  return { title: titleWords.join(" "), project, durationMinutes, status, unknownHandles };
}

export type CaretToken = { kind: "project" | "duration"; query: string; start: number; end: number };

/** The @ or # token being typed at the caret, for autocomplete. */
export function tokenAtCaret(text: string, caret: number): CaretToken | null {
  let start = caret;
  while (start > 0 && !/\s/.test(text[start - 1])) start--;
  let end = caret;
  while (end < text.length && !/\s/.test(text[end])) end++;

  const sigil = text[start];
  if (sigil !== "@" && sigil !== "#") return null;
  return { kind: sigil === "@" ? "project" : "duration", query: text.slice(start + 1, caret), start, end };
}

/** Replaces the token spanning [start, end) and returns the new text and caret position. */
export function replaceToken(text: string, token: Pick<CaretToken, "start" | "end">, replacement: string) {
  const after = text.slice(token.end);
  const followedBySpace = after.startsWith(" ");
  const insert = followedBySpace ? replacement : `${replacement} `;
  return {
    text: text.slice(0, token.start) + insert + after,
    caret: token.start + insert.length + (followedBySpace ? 1 : 0),
  };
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

/** Swaps the entry's project or duration token for `token`, or appends it if there is none. */
export function setToken(
  text: string,
  kind: CaretToken["kind"],
  token: string,
  projects: readonly QuickEntryProject[],
): string {
  const words = text.split(/\s+/).filter(Boolean);
  const index = words.findIndex((word) => {
    const bare = word.replace(TRAILING_PUNCTUATION_RE, "");
    return kind === "project"
      ? bare.startsWith("@") && matchProject(bare.slice(1), projects) !== null
      : bare.startsWith("#") && parseDuration(bare.slice(1)) !== null;
  });
  if (index === -1) words.push(token);
  else words[index] = token;
  return `${words.join(" ")} `;
}

/** Removes any !status tokens so the status picker can take over. */
export function stripStatusTokens(text: string): string {
  return text
    .split(/(\s+)/)
    .filter((part) => !STATUS_TOKENS[part.toLowerCase()])
    .join("")
    .replace(/\s{2,}/g, " ");
}
