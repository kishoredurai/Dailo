import { describe, expect, it } from "vitest";
import { ENTRY_CONTENT_MAX } from "@/lib/entry-content";
import { type DayLog, entryAdditionSchema, entryInputSchema, sortDayLogs, summarizeLogs } from "@/lib/work-logs";

const portal = { id: "p1", name: "Client Portal", colorHex: "#8b5cf6" };
const tools = { id: "p2", name: "internal tools", colorHex: "#10b981" };

let sequence = 0;
function log(overrides: Partial<DayLog> = {}): DayLog {
  sequence += 1;
  return {
    id: `log-${sequence}`,
    content: `Entry ${sequence}`,
    durationMinutes: 30,
    workDate: "2026-12-13",
    project: null,
    ...overrides,
  };
}

describe("summarizeLogs", () => {
  it("adds up the time and counts entries and blocker lines", () => {
    const summary = summarizeLogs([
      log({ project: portal, durationMinutes: 90, content: "- shipped\n- #blocker waiting on keys" }),
      log({ project: tools, durationMinutes: 60, content: "#blocker CI is red\n\n#note retry later" }),
      log({ durationMinutes: 15 }),
    ]);

    expect(summary).toEqual({ loggedMinutes: 165, entryCount: 3, blockerCount: 2 });
  });

  it("handles an empty day", () => {
    expect(summarizeLogs([])).toEqual({ loggedMinutes: 0, entryCount: 0, blockerCount: 0 });
  });
});

describe("sortDayLogs", () => {
  it("orders entries by project name, with general work last", () => {
    const general = log();
    const fix = log({ project: tools });
    const review = log({ project: portal });

    expect(sortDayLogs([general, fix, review]).map((entry) => entry.project?.name ?? "General")).toEqual([
      "Client Portal",
      "internal tools",
      "General",
    ]);
  });
});

describe("entry schemas", () => {
  const valid = {
    content: "\n\n- Ship it  \n- Review\n\n",
    projectId: null,
    durationMinutes: 0,
    workDate: "2026-12-13",
  } as const;

  it("normalises the Markdown", () => {
    expect(entryInputSchema.parse(valid).content).toBe("- Ship it  \n- Review");
  });

  it("requires text for a whole entry but not for an addition", () => {
    expect(entryInputSchema.safeParse({ ...valid, content: "  \n " }).success).toBe(false);
    expect(entryAdditionSchema.parse({ ...valid, content: "  \n ", durationMinutes: 30 }).content).toBe("");
  });

  it("rejects overlong entries, dates outside the supported range and fractional minutes", () => {
    expect(entryInputSchema.safeParse({ ...valid, content: "x".repeat(ENTRY_CONTENT_MAX + 1) }).success).toBe(false);
    expect(entryInputSchema.safeParse({ ...valid, workDate: "1999-12-31" }).success).toBe(false);
    expect(entryInputSchema.safeParse({ ...valid, durationMinutes: 1.5 }).success).toBe(false);
    expect(entryInputSchema.safeParse({ ...valid, durationMinutes: 1441 }).success).toBe(false);
    expect(entryInputSchema.safeParse({ ...valid, projectId: "not-a-uuid" }).success).toBe(false);
  });
});
