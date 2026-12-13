import { describe, expect, it } from "vitest";
import { type BackupDocument, createBackupBundle, parseBackup } from "@/lib/backup/format";

const PORTAL = "0b9f8a3e-5c1d-4e2a-9f3b-7d6c5b4a3e21";
const created = "2026-12-01T10:00:00.000Z";
const entry = (id: string, overrides: Partial<BackupDocument["entries"][number]>): BackupDocument["entries"][number] => ({
  id,
  projectId: PORTAL,
  title: "Work",
  notes: null,
  durationMinutes: 30,
  workDate: "2026-12-08",
  createdAt: created,
  ...overrides,
});

const document: BackupDocument = {
  format: "dailo-backup",
  version: 1,
  exportedAt: "2026-12-13T15:00:00.000Z",
  account: { name: "Kishore", email: "kishore@example.test", timezone: "Asia/Kolkata", reminderEnabled: true, reminderTime: "20:30" },
  projects: [{ id: PORTAL, name: "Client Portal", colorHex: "#6366f1", isArchived: false, createdAt: created }],
  entries: [
    entry("6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f", { title: "Old work", workDate: "2026-11-02" }),
    entry("7a2b3c4d-5e6f-4a7b-9c8d-0e1f2a3b4c5d", { title: "Wired up auth", durationMinutes: 90, workDate: "2026-12-06" }),
    entry("8b3c4d5e-6f7a-4b8c-ad9e-1f2a3b4c5d6e", { title: "Standup", projectId: null, notes: "Daily sync", durationMinutes: 15 }),
    entry("9c4d5e6f-7a8b-4c9d-be0f-2a3b4c5d6e7f", { title: "Plan sprint", durationMinutes: 60, workDate: "2026-12-11" }),
  ],
};

describe("createBackupBundle", () => {
  it("uses the whole document as the JSON snapshot", () => {
    const bundle = createBackupBundle(document, "2026-12-13");

    expect(bundle.date).toBe("2026-12-13");
    expect(JSON.parse(bundle.json)).toEqual(document);
  });

  it("writes reports for last week and this week", () => {
    const [lastWeek, thisWeek] = createBackupBundle(document, "2026-12-13").reports;

    expect(lastWeek.weekKey).toBe("2026-W49");
    expect(lastWeek.markdown).toContain("Wired up auth");
    expect(lastWeek.markdown).not.toContain("Standup");
    expect(thisWeek.weekKey).toBe("2026-W50");
    expect(thisWeek.markdown).toContain("## Client Portal");
    expect(thisWeek.markdown).toContain("Standup (15m)");
    expect(thisWeek.markdown).toContain("Plan sprint (1h)");
    expect(lastWeek.markdown + thisWeek.markdown).not.toContain("Old work");
  });

  it("rewrites the finished week on the Monday after", () => {
    const [lastWeek, thisWeek] = createBackupBundle(document, "2026-12-14").reports;

    expect(lastWeek.weekKey).toBe("2026-W50");
    expect(lastWeek.markdown).toContain("Standup");
    expect(thisWeek.markdown).toContain("Nothing logged this week.");
  });
});

describe("parseBackup", () => {
  it("accepts the JSON that backups contain", () => {
    const parsed = parseBackup(createBackupBundle(document, "2026-12-13").json);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.projects).toEqual([{ id: PORTAL, name: "Client Portal", colorHex: "#6366f1", isArchived: false, createdAt: created }]);
    expect(parsed.data.entries).toHaveLength(4);
    expect(parsed.data.entries[2]).toMatchObject({ title: "Standup", projectId: null, notes: "Daily sync" });
  });

  it("still restores backups made when entries had a status", () => {
    const old = { ...document, entries: document.entries.map((item) => ({ ...item, status: "TODO" })) };

    const parsed = parseBackup(JSON.stringify(old));

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.entries).toHaveLength(4);
    expect(parsed.data.entries[0]).not.toHaveProperty("status");
  });

  it.each([
    ["{ not json", "That file isn't valid JSON."],
    [JSON.stringify({ hello: "world" }), "That file isn't a Dailo backup."],
    [JSON.stringify({ format: "dailo-backup", version: 2 }), "Backup version 2 isn't supported."],
  ])("rejects %s", (text, error) => {
    expect(parseBackup(text)).toEqual({ ok: false, error });
  });

  it("points at the first invalid value", () => {
    const broken = { ...document, entries: [{ ...document.entries[0], workDate: "13/12/2026" }] };

    expect(parseBackup(JSON.stringify(broken))).toEqual({
      ok: false,
      error: "The backup has an invalid value at entries[0].workDate: Pick a valid date.",
    });
  });
});
