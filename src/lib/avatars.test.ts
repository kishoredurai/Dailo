import { describe, expect, it } from "vitest";
import { avatarPath, imageType } from "@/lib/avatars";

const bytes = (...values: (number | string)[]) =>
  new Uint8Array(values.flatMap((value) => (typeof value === "string" ? [...value].map((char) => char.charCodeAt(0)) : [value])));

describe("imageType", () => {
  it("recognizes PNG, JPEG and WebP by their first bytes", () => {
    expect(imageType(bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a, 0, 0))).toBe("image/png");
    expect(imageType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10, "JFIF"))).toBe("image/jpeg");
    expect(imageType(bytes("RIFF", 0x24, 0, 0, 0, "WEBPVP8 "))).toBe("image/webp");
  });

  it("refuses anything else, including SVG and HTML that could run scripts", () => {
    expect(imageType(bytes('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(imageType(bytes("<!doctype html><script>"))).toBeNull();
    expect(imageType(bytes("GIF89a", 1, 0, 1, 0))).toBeNull();
    expect(imageType(bytes("RIFF", 0x24, 0, 0, 0, "WAVEfmt "))).toBeNull();
    expect(imageType(bytes(0x89, "PN"))).toBeNull();
    expect(imageType(new Uint8Array())).toBeNull();
  });
});

describe("avatarPath", () => {
  it("changes whenever the photo does", () => {
    const userId = "3f1c2b8e-8c1d-4f7a-9b2e-6d5a4c3b2a10";
    expect(avatarPath(userId, new Date("2026-12-14T06:00:00Z"))).toBe(`/api/avatars/${userId}?v=1797228000000`);
  });
});
