import { describe, expect, it } from "vitest";
import {
  appendContent,
  countTags,
  decodeEntities,
  entrySections,
  findEntryTokens,
  leadingTag,
  legacyContent,
  lineTag,
  normalizeContent,
  retagLine,
  sectionedMarkdown,
  splitTags,
  taggedLines,
  tokenRemovalRange,
  tokenRemovalRanges,
} from "@/lib/entry-content";

const projects = [
  { id: "1", name: "Client Portal", colorHex: "#3b82f6" },
  { id: "2", name: "Client Onboarding", colorHex: "#10b981" },
  { id: "3", name: "Internal Tools", colorHex: "#f97316" },
];

describe("normalizeContent", () => {
  it("drops leading blank lines and trailing whitespace but keeps inner spacing", () => {
    expect(normalizeContent("\n  \n- one\n\n- two  \n\n")).toBe("- one\n\n- two");
  });

  it("normalises Windows line endings", () => {
    expect(normalizeContent("a\r\nb\rc")).toBe("a\nb\nc");
  });
});

describe("appendContent", () => {
  it("adds the new text as its own paragraph", () => {
    expect(appendContent("Fixed the export", "Reviewed PR #42")).toBe("Fixed the export\n\nReviewed PR #42");
  });

  it("returns whichever side has text when the other is blank", () => {
    expect(appendContent("", "- first")).toBe("- first");
    expect(appendContent("Kept\n", "  \n")).toBe("Kept");
  });
});

describe("legacyContent", () => {
  it("puts notes after the title", () => {
    expect(legacyContent("Fix invoice export", "Customer: ACME\nShipped in v2.3")).toBe(
      "Fix invoice export\n\nCustomer: ACME\nShipped in v2.3",
    );
    expect(legacyContent("Team standup", null)).toBe("Team standup");
    expect(legacyContent("Team standup", "   ")).toBe("Team standup");
  });
});

describe("decodeEntities", () => {
  it("turns the entities the editor writes back into text", () => {
    expect(decodeEntities("a &lt; b &amp;&amp; c &gt; d &quot;x&quot; &#39;y&#x27;")).toBe(`a < b && c > d "x" 'y'`);
  });

  it("leaves bare ampersands and unknown entities alone", () => {
    expect(decodeEntities("R&D &bogus; &#0;")).toBe("R&D &bogus; &#0;");
  });
});

describe("tags", () => {
  it("finds #blocker and #note as whole words anywhere in a line", () => {
    expect(lineTag("#blocker waiting on API keys")).toBe("blocker");
    expect(lineTag("Deploy is done #note check logs")).toBe("note");
    expect(lineTag("(#Blocker) design review")).toBe("blocker");
  });

  it("ignores lookalikes", () => {
    expect(lineTag("#blockers and #notebook")).toBeNull();
    expect(lineTag("see example.com/#note")).toBeNull();
    expect(lineTag("issue#blocker")).toBeNull();
  });

  it("lets a blocker outrank a note on the same line", () => {
    expect(lineTag("#note this is also a #blocker")).toBe("blocker");
  });

  it("splits text around tags for drawing them", () => {
    expect(splitTags("Waiting #blocker on keys")).toEqual([
      { text: "Waiting ", tag: null },
      { text: "#blocker", tag: "blocker" },
      { text: " on keys", tag: null },
    ]);
    expect(splitTags("plain")).toEqual([{ text: "plain", tag: null }]);
  });

  it("counts tagged lines", () => {
    expect(countTags("#blocker one\n- #blocker two\n- fine #note\nnothing")).toEqual({ blocker: 2, note: 1 });
  });

  it("collects tagged lines without their markers for summaries", () => {
    const content = "- #blocker waiting on **API keys**\n1. done #note logs are noisy\n- fine";
    expect(taggedLines(content, "blocker")).toEqual(["waiting on **API keys**"]);
    expect(taggedLines(content, "note")).toEqual(["done logs are noisy"]);
  });
});

describe("entrySections", () => {
  it("moves blockers and notes out of the text, keeping the rest in order", () => {
    const content = [
      "Fixed the export",
      "#blocker waiting on a test account",
      "Customer: ACME",
      "",
      "#note reboot the runners weekly",
      "",
      "- Upgraded CI",
      "- #blocker no access to staging",
      "- Wrote docs",
    ].join("\n");

    expect(entrySections(content)).toEqual({
      body: "Fixed the export\nCustomer: ACME\n\n- Upgraded CI\n- Wrote docs",
      blocker: ["waiting on a test account", "no access to staging"],
      note: ["reboot the runners weekly"],
    });
  });

  it("strips quote and heading markers and drops tags with nothing after them", () => {
    expect(entrySections("> #note from the call\n## #blocker vendor\n#blocker")).toEqual({
      body: "",
      blocker: ["vendor"],
      note: ["from the call"],
    });
  });

  it("leaves code blocks alone", () => {
    const content = "```\n#note not a note\n```";
    expect(entrySections(content)).toEqual({ body: content, blocker: [], note: [] });
  });

  it("writes the same layout as Markdown", () => {
    expect(sectionedMarkdown("Shipped it\n#note tell QA\n#blocker no keys\n#note and docs")).toBe(
      "Shipped it\n\n**Blockers**\n\n- no keys\n\n**Notes**\n\n- tell QA\n- and docs",
    );
    expect(sectionedMarkdown("#blocker only this")).toBe("**Blockers**\n\n- only this");
    expect(sectionedMarkdown("Plain")).toBe("Plain");
  });
});

describe("line tags for the toolbar", () => {
  it("reads the tag a line starts with", () => {
    expect(leadingTag("#blocker waiting")).toBe("blocker");
    expect(leadingTag("#NOTE remember")).toBe("note");
    expect(leadingTag("waiting #blocker")).toBeNull();
    expect(leadingTag("#blockers")).toBeNull();
  });

  it("swaps, adds and removes the leading tag", () => {
    expect(retagLine("Waiting on keys", "blocker")).toEqual({ remove: 0, insert: "#blocker " });
    expect(retagLine("#note Waiting on keys", "blocker")).toEqual({ remove: 6, insert: "#blocker " });
    expect(retagLine("#blocker Waiting on keys", null)).toEqual({ remove: 9, insert: "" });
  });
});

describe("findEntryTokens", () => {
  it("finds project and duration tokens with their positions", () => {
    expect(findEntryTokens("Fix export @client-portal #1h30m", projects)).toEqual([
      { kind: "project", start: 11, end: 25, project: projects[0] },
      { kind: "duration", start: 26, end: 32, minutes: 90 },
    ]);
  });

  it("reads a bare number as hours", () => {
    expect(findEntryTokens("Reviewed designs #5", projects)).toEqual([{ kind: "duration", start: 17, end: 19, minutes: 300 }]);
    expect(findEntryTokens("#0.5 standup", projects)).toEqual([{ kind: "duration", start: 0, end: 4, minutes: 30 }]);
  });

  it("leaves issue numbers, tags, unknown handles and emails as text", () => {
    expect(findEntryTokens("PR #123 with @alice #blocker, mail ops@client.com", projects)).toEqual([]);
  });

  it("ignores ambiguous project prefixes", () => {
    expect(findEntryTokens("@client", projects)).toEqual([]);
    expect(findEntryTokens("@int", projects)).toMatchObject([{ kind: "project", project: projects[2] }]);
  });

  it("stops tokens before trailing punctuation", () => {
    expect(findEntryTokens("Shipped @client-portal, took #2h.", projects)).toEqual([
      { kind: "project", start: 8, end: 22, project: projects[0] },
      { kind: "duration", start: 29, end: 32, minutes: 120 },
    ]);
  });
});

describe("token removal", () => {
  it("takes the following space, or the preceding one at the end of a line", () => {
    expect(tokenRemovalRange("#1h Fixed it", { start: 0, end: 3 })).toEqual({ from: 0, to: 4 });
    expect(tokenRemovalRange("Fixed it #1h", { start: 9, end: 12 })).toEqual({ from: 8, to: 12 });
    expect(tokenRemovalRange("Shipped #2h, done", { start: 8, end: 11 })).toEqual({ from: 7, to: 11 });
  });

  it("merges neighbouring tokens so removing them never overlaps", () => {
    const text = "#1h #30m";
    const tokens = findEntryTokens(text, projects);
    const ranges = tokenRemovalRanges(text, tokens);
    expect(ranges).toEqual([{ from: 0, to: 8 }]);
  });

  it("leaves single spaces between the remaining words", () => {
    const text = "Fixed @int bug #1h then #30m more";
    const ranges = tokenRemovalRanges(text, findEntryTokens(text, projects));
    let result = text;
    for (const { from, to } of [...ranges].reverse()) result = result.slice(0, from) + result.slice(to);
    expect(result).toBe("Fixed bug then more");
  });
});
