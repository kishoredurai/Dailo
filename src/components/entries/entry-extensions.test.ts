import { MarkdownManager } from "@tiptap/markdown";
import { describe, expect, it } from "vitest";
import { entrySchemaExtensions } from "@/components/entries/entry-extensions";

const markdown = new MarkdownManager({ extensions: entrySchemaExtensions() });
const roundTrip = (content: string) => markdown.serialize(markdown.parse(content));

describe("entry Markdown", () => {
  it.each([
    ["paragraphs", "Fixed the export\n\nReviewed PR #42"],
    ["soft line breaks from older notes", "Customer: ACME\nShipped in v2.3"],
    ["bullet lists", "- one\n- two"],
    ["numbered lists", "1. first\n2. second"],
    ["nested lists", "1. parent\n   - child\n2. next"],
    ["bold and italic", "**shipped** the *login* page"],
    ["tags at the start of a line", "#blocker waiting on API keys"],
    ["tags inside list items", "- done #note check the logs"],
    ["headings from pasted Markdown", "# Release\n\nNotes"],
    ["an entry merged from several", "Team standup\n\nSecond standup\n\nline one\nline two"],
  ])("keeps %s unchanged when the editor opens and saves them", (_, content) => {
    expect(roundTrip(content)).toBe(content);
  });

  it("treats #blocker and #note as plain text rather than headings", () => {
    const doc = markdown.parse("#blocker waiting\n\n#note remember");
    expect(doc.content?.map((node) => node.type)).toEqual(["paragraph", "paragraph"]);
  });

  it("keeps < and & as text that the renderer can decode", () => {
    const saved = roundTrip("a < b & c");
    expect(markdown.parse(saved).content?.[0].content?.[0].text).toBe("a < b & c");
  });
});
