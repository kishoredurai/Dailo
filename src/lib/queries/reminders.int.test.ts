import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { users } from "@/db/schema";
import { claimDueReminders } from "@/lib/queries/reminders";
import * as factories from "@/test/factories";

// Users default to Asia/Kolkata (UTC+5:30) with a 20:30 reminder, which is 15:00 UTC.
const DUE = "2026-12-13T15:00:00Z";

const claimedIds = async (instant: string) =>
  (await claimDueReminders(new Date(instant))).map((user) => user.id).sort();

describe("claimDueReminders", () => {
  it("claims users once their reminder time arrives", async () => {
    const user = await factories.createUser();

    expect(await claimedIds("2026-12-13T14:59:00Z")).toEqual([]);
    expect(await claimDueReminders(new Date(DUE))).toEqual([
      { id: user.id, name: user.name, encryptedAlertConfig: null, localDate: "2026-12-13" },
    ]);
  });

  it("still claims late runs inside the two hour window, but not after it", async () => {
    const late = await factories.createUser();
    expect(await claimedIds("2026-12-13T16:59:00Z")).toEqual([late.id]);

    await factories.createUser();
    expect(await claimedIds("2026-12-13T17:00:00Z")).toEqual([]);
  });

  it("uses each user's own time zone and calendar day", async () => {
    const newYork = await factories.createUser({ timezone: "America/New_York" });
    await factories.createUser(); // 07:00 in Kolkata

    expect(await claimDueReminders(new Date("2026-12-14T01:30:00Z"))).toEqual([
      expect.objectContaining({ id: newYork.id, localDate: "2026-12-13" }),
    ]);
  });

  it("reminds each user at most once per local day", async () => {
    const user = await factories.createUser();

    expect(await claimedIds(DUE)).toEqual([user.id]);
    expect(await claimedIds("2026-12-13T15:15:00Z")).toEqual([]);
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row.lastReminderSentAt).toEqual(new Date(DUE));

    expect(await claimedIds("2026-12-14T15:00:00Z")).toEqual([user.id]);
  });

  it("counts days in the user's time zone, not UTC", async () => {
    // 00:30 on Dec 13 in Kolkata, which is still Dec 12 in UTC.
    await factories.createUser({ lastReminderSentAt: new Date("2026-12-12T19:00:00Z") });

    expect(await claimedIds(DUE)).toEqual([]);
  });

  it("skips users who logged work today, but not to-dos or other days", async () => {
    const done = await factories.createUser();
    const inProgress = await factories.createUser();
    const plannedOnly = await factories.createUser();
    const loggedYesterday = await factories.createUser();
    await factories.createWorkLog(done.id, { workDate: "2026-12-13", status: "DONE" });
    await factories.createWorkLog(inProgress.id, { workDate: "2026-12-13", status: "IN_PROGRESS" });
    await factories.createWorkLog(plannedOnly.id, { workDate: "2026-12-13", status: "TODO" });
    await factories.createWorkLog(loggedYesterday.id, { workDate: "2026-12-12" });

    expect(await claimedIds(DUE)).toEqual([plannedOnly.id, loggedYesterday.id].sort());
  });

  it("skips users with reminders off or settings Postgres can't read", async () => {
    const due = await factories.createUser();
    await factories.createUser({ reminderEnabled: false });
    await factories.createUser({ timezone: "Mars/Olympus_Mons" });
    await factories.createUser({ reminderTime: "half past eight" });

    expect(await claimedIds(DUE)).toEqual([due.id]);
  });

  it("never hands the same user to two overlapping runs", async () => {
    const created = await Promise.all(Array.from({ length: 5 }, () => factories.createUser()));

    const runs = await Promise.all([claimedIds(DUE), claimedIds(DUE), claimedIds(DUE)]);

    expect(runs.flat().sort()).toEqual(created.map((user) => user.id).sort());
  });
});
