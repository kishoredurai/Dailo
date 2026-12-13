import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";

/**
 * The entry document model. Headings, quotes and code stay in the schema so pasted or
 * restored Markdown keeps its text, but only the formats in ENTRY_INPUT_RULES have typing
 * shortcuts; a heading rule would also fight with #tags at the start of a line.
 */
export function entrySchemaExtensions() {
  return [
    StarterKit.configure({
      underline: false,
      trailingNode: false,
      dropcursor: false,
      gapcursor: false,
      link: { openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: "https" },
    }),
  ];
}

export function entryExtensions() {
  return [...entrySchemaExtensions(), Markdown];
}

/** "- " and "1. " start lists; **bold**, *italic*, `code` and ~~strike~~ format as you type. */
export const ENTRY_INPUT_RULES = ["bulletList", "orderedList", "bold", "italic", "code", "strike"];
