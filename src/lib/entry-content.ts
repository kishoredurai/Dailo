/**
 * An entry is Markdown written in the entry editor: paragraphs, bullet and numbered
 * lists, bold and italic. Writing #blocker or #note in a line highlights that line.
 *
 * While writing, @project picks the entry's project and #duration adds time; those
 * tokens are lifted out of the text, so they never end up in the saved entry.
 */
import {
  HANDLE_RE,
  matchProject,
  parseDuration,
  type QuickEntryProject,
  TRAILING_PUNCTUATION_RE,
} from "@/lib/quick-entry";

export const ENTRY_CONTENT_MAX = 20_000;

export type EntryTag = "blocker" | "note";

export const ENTRY_TAGS: readonly EntryTag[] = ["blocker", "note"];

const TAG_SOURCE = String.raw`(?<![\p{L}\p{N}_#&/-])#(blocker|note)(?![\p{L}\p{N}_-])`;

const tagMatches = (text: string) => text.matchAll(new RegExp(TAG_SOURCE, "giu"));

/** Line endings normalised, without leading blank lines or trailing whitespace. */
export function normalizeContent(content: string): string {
  return content
    .replace(/\r\n?/g, "\n")
    .replace(/^(?:[ \t]*\n)+/, "")
    .trimEnd();
}

/** Adds `addition` below `existing`, separated by a blank line so it starts its own paragraph or list. */
export function appendContent(existing: string, addition: string): string {
  const head = normalizeContent(existing);
  const tail = normalizeContent(addition);
  if (!head) return tail;
  if (!tail) return head;
  return `${head}\n\n${tail}`;
}

const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };

/** The editor writes <, > and & as HTML entities; this turns them back into text. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (!code.startsWith("#")) return NAMED_ENTITIES[code.toLowerCase()] ?? entity;
    const point = code[1].toLowerCase() === "x" ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  });
}

/** Entries from before the editor had a title and optional notes. */
export function legacyContent(title: string, notes: string | null | undefined): string {
  return appendContent(title, notes ?? "");
}

export type TextSegment = { text: string; tag: EntryTag | null };

/** Splits text around #blocker and #note so they can be drawn as labels. */
export function splitTags(text: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let last = 0;
  for (const match of tagMatches(text)) {
    if (match.index > last) segments.push({ text: text.slice(last, match.index), tag: null });
    segments.push({ text: match[0], tag: match[1].toLowerCase() as EntryTag });
    last = match.index + match[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last), tag: null });
  return segments;
}

/** The highlight for a line: a blocker outranks a note. */
export function lineTag(text: string): EntryTag | null {
  let tag: EntryTag | null = null;
  for (const match of tagMatches(text)) {
    if (match[1].toLowerCase() === "blocker") return "blocker";
    tag = "note";
  }
  return tag;
}

/** Quote, heading and list markers at the start of a line. */
const LINE_PREFIX_RE = /^\s*(?:>\s*)*(?:#{1,6}\s+)?(?:(?:[-*+]|\d+[.)])\s+)?/;
const FENCE_RE = /^\s*(?:```|~~~)/;

export type EntrySections = { body: string } & Record<EntryTag, string[]>;

/**
 * An entry as it's shown: its text, then the lines marked #blocker and the lines
 * marked #note, each without its markers or tags. Code blocks are left as they are.
 */
export function entrySections(content: string): EntrySections {
  const sections: EntrySections = { body: "", blocker: [], note: [] };
  const body: string[] = [];
  let fenced = false;
  for (const line of content.split("\n")) {
    if (FENCE_RE.test(line)) fenced = !fenced;
    const tag = fenced ? null : lineTag(line);
    if (!tag) {
      body.push(line);
      continue;
    }
    const text = line
      .replace(LINE_PREFIX_RE, "")
      .replace(new RegExp(TAG_SOURCE, "giu"), "")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (text) sections[tag].push(text);
  }
  sections.body = normalizeContent(body.join("\n")).replace(/\n{3,}/g, "\n\n");
  return sections;
}

/** An entry as Markdown laid out the way it's shown: its text, then Blockers, then Notes. */
export function sectionedMarkdown(content: string): string {
  const { body, blocker, note } = entrySections(content);
  const parts = body ? [body] : [];
  if (blocker.length > 0) parts.push("**Blockers**", blocker.map((line) => `- ${line}`).join("\n"));
  if (note.length > 0) parts.push("**Notes**", note.map((line) => `- ${line}`).join("\n"));
  return parts.join("\n\n");
}

/** How many blockers and notes an entry has. */
export function countTags(content: string): Record<EntryTag, number> {
  const { blocker, note } = entrySections(content);
  return { blocker: blocker.length, note: note.length };
}

/** The lines marked with `tag`, without their markers or tags, for summaries. */
export function taggedLines(content: string, tag: EntryTag): string[] {
  return entrySections(content)[tag];
}

export type EntryToken<P extends QuickEntryProject = QuickEntryProject> =
  | { kind: "project"; start: number; end: number; project: P }
  | { kind: "duration"; start: number; end: number; minutes: number };

const TOKEN_RE = /(?<!\S)[@#][^\s@#]+/gu;

/** Complete @project and #duration tokens in a line; unknown handles and tags stay text. */
export function findEntryTokens<P extends QuickEntryProject>(text: string, projects: readonly P[]): EntryToken<P>[] {
  const tokens: EntryToken<P>[] = [];
  for (const match of text.matchAll(TOKEN_RE)) {
    const body = match[0].slice(1).replace(TRAILING_PUNCTUATION_RE, "");
    const start = match.index;
    const end = start + 1 + body.length;
    if (match[0].startsWith("@")) {
      const project = HANDLE_RE.test(body) ? matchProject(body, projects) : null;
      if (project) tokens.push({ kind: "project", start, end, project });
    } else {
      const minutes = parseDuration(body);
      if (minutes !== null) tokens.push({ kind: "duration", start, end, minutes });
    }
  }
  return tokens;
}

const isSpace = (char: string | undefined) => char !== undefined && char !== "\n" && /\s/.test(char);

/** The span to delete for a token, taking one neighbouring space with it so no double space is left. */
export function tokenRemovalRange(text: string, token: { start: number; end: number }) {
  if (isSpace(text[token.end])) return { from: token.start, to: token.end + 1 };
  if (isSpace(text[token.start - 1])) return { from: token.start - 1, to: token.end };
  return { from: token.start, to: token.end };
}

/** Removal spans for several tokens in one line, merged where neighbours share a space. */
export function tokenRemovalRanges(text: string, tokens: readonly { start: number; end: number }[]) {
  const ranges: { from: number; to: number }[] = [];
  for (const range of tokens.map((token) => tokenRemovalRange(text, token)).sort((a, b) => a.from - b.from)) {
    const last = ranges.at(-1);
    if (last && range.from <= last.to) last.to = Math.max(last.to, range.to);
    else ranges.push({ ...range });
  }
  return ranges;
}

const LEADING_TAG_RE = /^#(blocker|note)(?![\p{L}\p{N}_-])[^\S\n]?/iu;

/** The tag a line starts with, which is what the toolbar's Blocker and Note buttons toggle. */
export function leadingTag(text: string): EntryTag | null {
  return (LEADING_TAG_RE.exec(text)?.[1].toLowerCase() as EntryTag | undefined) ?? null;
}

/** How to make a line start with `tag` (or with no tag): characters to delete at its start, then text to insert. */
export function retagLine(text: string, tag: EntryTag | null): { remove: number; insert: string } {
  return { remove: LEADING_TAG_RE.exec(text)?.[0].length ?? 0, insert: tag ? `#${tag} ` : "" };
}
