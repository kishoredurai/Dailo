import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { sendNotification, WebPushError } from "web-push";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { removePushSubscription, savePushSubscription, sendTestPush } from "@/lib/actions/push";
import * as factories from "@/test/factories";
import { signInAs } from "@/test/session";

const subscription = (endpoint = "https://fcm.googleapis.com/fcm/send/abc123") => ({
  endpoint,
  keys: { p256dh: "BKey", auth: "authSecret" },
});

const rows = () => db.select().from(pushSubscriptions);

describe("savePushSubscription", () => {
  it("stores the browser's subscription with a device label", async () => {
    const user = await factories.createUser();
    signInAs(user);

    const result = await savePushSubscription(subscription(), "Chrome on Android");

    expect(result.ok).toBe(true);
    expect(await rows()).toEqual([
      expect.objectContaining({
        userId: user.id,
        endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
        p256dh: "BKey",
        auth: "authSecret",
        deviceLabel: "Chrome on Android",
      }),
    ]);
  });

  it("updates an existing endpoint, moving it to whoever subscribed last", async () => {
    const alice = await factories.createUser();
    const bob = await factories.createUser();
    signInAs(alice);
    await savePushSubscription(subscription(), "Chrome on macOS");

    signInAs(bob);
    await savePushSubscription({ ...subscription(), keys: { p256dh: "NewKey", auth: "newAuth" } }, "Chrome on macOS");

    expect(await rows()).toEqual([expect.objectContaining({ userId: bob.id, p256dh: "NewKey", auth: "newAuth" })]);
  });

  it("refuses endpoints that aren't browser push services", async () => {
    const user = await factories.createUser();
    signInAs(user);

    const result = await savePushSubscription(subscription("https://169.254.169.254/latest/meta-data"), "Evil");

    expect(result).toMatchObject({ ok: false });
    expect(await rows()).toEqual([]);
  });
});

describe("removePushSubscription", () => {
  it("removes the user's own device but not someone else's", async () => {
    const alice = await factories.createUser();
    const bob = await factories.createUser();
    const alicesPhone = await factories.createPushSubscription(alice.id);
    const bobsLaptop = await factories.createPushSubscription(bob.id);
    signInAs(alice);

    expect(await removePushSubscription(bobsLaptop.id)).toMatchObject({ ok: false });
    expect(await removePushSubscription(alicesPhone.id)).toEqual({ ok: true, data: null });

    expect((await rows()).map((row) => row.id)).toEqual([bobsLaptop.id]);
  });
});

describe("sendTestPush", () => {
  it("sends a notification payload the service worker understands", async () => {
    const user = await factories.createUser();
    const device = await factories.createPushSubscription(user.id);
    signInAs(user);

    expect(await sendTestPush(device.id)).toEqual({ ok: true, data: null });

    const [target, payload] = vi.mocked(sendNotification).mock.calls[0];
    expect(target).toEqual({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } });
    expect(JSON.parse(payload as string)).toMatchObject({ title: expect.any(String), body: expect.any(String), url: "/#log" });
  });

  it("deletes subscriptions the push service reports as gone", async () => {
    const user = await factories.createUser();
    const device = await factories.createPushSubscription(user.id);
    signInAs(user);
    vi.mocked(sendNotification).mockRejectedValueOnce(new WebPushError("Gone", 410, {}, "", device.endpoint));

    expect(await sendTestPush(device.id)).toMatchObject({ ok: false, error: expect.stringContaining("expired") });
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.id, device.id))).toEqual([]);
  });

  it("keeps the subscription after a temporary failure", async () => {
    const user = await factories.createUser();
    const device = await factories.createPushSubscription(user.id);
    signInAs(user);
    vi.mocked(sendNotification).mockRejectedValueOnce(new WebPushError("Unavailable", 503, {}, "", device.endpoint));
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await sendTestPush(device.id)).toMatchObject({ ok: false });
    expect(await rows()).toHaveLength(1);
  });

  it("can't target another user's device", async () => {
    const alice = await factories.createUser();
    const bob = await factories.createUser();
    const bobsDevice = await factories.createPushSubscription(bob.id);
    signInAs(alice);

    expect(await sendTestPush(bobsDevice.id)).toMatchObject({ ok: false });
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
