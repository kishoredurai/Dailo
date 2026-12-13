import { describe, expect, it } from "vitest";
import { isPublicAddress } from "@/lib/net";
import {
  describeDevice,
  isKnownPushService,
  maskUrl,
  reminderSettingsSchema,
  telegramChatIdSchema,
  webhookUrlSchema,
} from "@/lib/reminders";

describe("reminderSettingsSchema", () => {
  it("accepts 24h times and known time zones", () => {
    expect(
      reminderSettingsSchema.safeParse({ reminderEnabled: true, reminderTime: "08:05", timezone: "America/New_York" }).success,
    ).toBe(true);
  });

  it("rejects malformed times and unknown zones", () => {
    for (const reminderTime of ["8:30", "24:00", "20:60", "20:30:00", ""]) {
      expect(reminderSettingsSchema.safeParse({ reminderEnabled: true, reminderTime, timezone: "UTC" }).success).toBe(false);
    }
    expect(
      reminderSettingsSchema.safeParse({ reminderEnabled: true, reminderTime: "20:30", timezone: "Mars/Olympus" }).success,
    ).toBe(false);
  });
});

describe("telegramChatIdSchema", () => {
  it("accepts user and group ids and trims them", () => {
    expect(telegramChatIdSchema.parse(" 123456789 ")).toBe("123456789");
    expect(telegramChatIdSchema.parse("-1001234567890")).toBe("-1001234567890");
  });

  it("rejects usernames and junk", () => {
    for (const value of ["@kishore", "12ab34", "1234", ""]) expect(telegramChatIdSchema.safeParse(value).success).toBe(false);
  });
});

describe("webhookUrlSchema", () => {
  it("accepts https URLs", () => {
    expect(webhookUrlSchema.parse(" https://hooks.slack.com/services/T0/B0/xyz ")).toBe("https://hooks.slack.com/services/T0/B0/xyz");
  });

  it("rejects other schemes and non-URLs", () => {
    for (const value of ["http://example.com/hook", "ftp://example.com", "javascript:alert(1)", "not a url"]) {
      expect(webhookUrlSchema.safeParse(value).success).toBe(false);
    }
  });
});

describe("maskUrl", () => {
  it("keeps the host and the last characters of the path", () => {
    expect(maskUrl("https://hooks.slack.com/services/T000/B000/abcdWXYZ")).toBe("hooks.slack.com/…WXYZ");
    expect(maskUrl("https://example.com/")).toBe("example.com");
    expect(maskUrl("garbage")).toBe("a saved URL");
  });
});

describe("isKnownPushService", () => {
  it("accepts the major browsers' push services", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/abc:def",
      "https://updates.push.services.mozilla.com/wpush/v2/gAAA",
      "https://web.push.apple.com/QGdk",
      "https://wns2-par02p.notify.windows.com/w/?token=x",
    ]) {
      expect(isKnownPushService(endpoint)).toBe(true);
    }
  });

  it("rejects anything the server shouldn't POST to", () => {
    for (const endpoint of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com:8443/fcm/send/abc",
      "https://evilfcm.googleapis.com.attacker.dev/x",
      "https://attacker.dev/fcm.googleapis.com",
      "https://169.254.169.254/latest/meta-data",
      "not a url",
    ]) {
      expect(isKnownPushService(endpoint)).toBe(false);
    }
  });
});

describe("describeDevice", () => {
  it("names common browsers and platforms", () => {
    const cases: [string, number, string][] = [
      ["Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36", 5, "Chrome on Android"],
      ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1", 5, "Safari on iPhone"],
      ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15", 5, "Safari on iPad"],
      ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15", 0, "Safari on macOS"],
      ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Safari/537.36 Edg/143.0", 0, "Edge on Windows"],
      ["Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0", 0, "Firefox on Linux"],
      ["curl/8.0", 0, "Browser"],
    ];
    for (const [userAgent, touchPoints, label] of cases) expect(describeDevice(userAgent, touchPoints)).toBe(label);
  });
});

describe("isPublicAddress", () => {
  it("allows public IPv4 and IPv6 addresses", () => {
    for (const address of ["8.8.8.8", "1.1.1.1", "142.250.183.14", "2606:4700:4700::1111", "2a00:1450:4001:82a::200e"]) {
      expect(isPublicAddress(address)).toBe(true);
    }
  });

  it("blocks loopback, private, link-local, metadata and mapped addresses", () => {
    for (const address of [
      "127.0.0.1",
      "10.1.2.3",
      "172.20.0.5",
      "192.168.1.10",
      "169.254.169.254",
      "100.100.100.200",
      "0.0.0.0",
      "255.255.255.255",
      "::1",
      "::",
      "fd00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "::ffff:a9fe:a9fe",
      "64:ff9b::a00:1",
      "not-an-ip",
    ]) {
      expect(isPublicAddress(address)).toBe(false);
    }
  });
});
