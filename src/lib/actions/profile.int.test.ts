import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { userAvatars, users } from "@/db/schema";
import { removeProfilePhoto, updateDisplayName, updateTimeZone, uploadProfilePhoto } from "@/lib/actions/profile";
import { MAX_AVATAR_BYTES } from "@/lib/avatars";
import * as factories from "@/test/factories";
import { signInAs } from "@/test/session";

const DONE = { ok: true, data: null };
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d];
const WEBP = [..."RIFF"].map((char) => char.charCodeAt(0)).concat([0x24, 0, 0, 0], [..."WEBPVP8 "].map((char) => char.charCodeAt(0)));

function photoForm(bytes: number[] | Uint8Array, type = "image/png") {
  const form = new FormData();
  form.set("photo", new File([new Uint8Array(bytes)], "photo", { type }));
  return form;
}

async function userRow(userId: string) {
  const [row] = await db.select().from(users).where(eq(users.id, userId));
  return row;
}

async function storedPhoto(userId: string) {
  const [row] = await db.select().from(userAvatars).where(eq(userAvatars.userId, userId));
  return row;
}

describe("updateDisplayName", () => {
  it("saves the trimmed name for the signed-in user only", async () => {
    const alice = await factories.createUser({ name: "Alice" });
    const bob = await factories.createUser({ name: "Bob" });
    signInAs(alice);

    expect(await updateDisplayName("  Alice Liddell ")).toEqual(DONE);

    expect(await userRow(alice.id)).toMatchObject({ name: "Alice Liddell" });
    expect(await userRow(bob.id)).toMatchObject({ name: "Bob" });
  });

  it("refuses an empty or overlong name without saving", async () => {
    const alice = await factories.createUser({ name: "Alice" });
    signInAs(alice);

    expect(await updateDisplayName("   ")).toEqual({ ok: false, error: "Enter a name." });
    expect(await updateDisplayName("x".repeat(101))).toEqual({ ok: false, error: "Use at most 100 characters." });
    expect(await userRow(alice.id)).toMatchObject({ name: "Alice" });
  });
});

describe("updateTimeZone", () => {
  it("stores time zone aliases under their current name", async () => {
    const user = await factories.createUser({ timezone: "UTC" });
    signInAs(user);

    expect(await updateTimeZone("Asia/Calcutta")).toEqual(DONE);

    expect(await userRow(user.id)).toMatchObject({ timezone: "Asia/Kolkata" });
  });

  it("refuses zones that don't exist", async () => {
    const user = await factories.createUser({ timezone: "UTC" });
    signInAs(user);

    expect(await updateTimeZone("Mars/Base")).toEqual({ ok: false, error: "Pick a time zone from the list" });
    expect(await userRow(user.id)).toMatchObject({ timezone: "UTC" });
  });
});

describe("uploadProfilePhoto", () => {
  it("stores the photo and points the account's image at it", async () => {
    const user = await factories.createUser();
    signInAs(user);

    expect(await uploadProfilePhoto(photoForm(PNG))).toEqual(DONE);

    const photo = await storedPhoto(user.id);
    expect(photo).toMatchObject({ contentType: "image/png" });
    expect([...photo.data]).toEqual(PNG);
    expect((await userRow(user.id)).image).toBe(`/api/avatars/${user.id}?v=${photo.updatedAt.getTime()}`);
  });

  it("replaces an earlier photo, with a new address so browsers fetch it again", async () => {
    const user = await factories.createUser();
    signInAs(user);
    await uploadProfilePhoto(photoForm(PNG));
    const firstImage = (await userRow(user.id)).image;
    await new Promise((resolve) => setTimeout(resolve, 5));

    expect(await uploadProfilePhoto(photoForm(WEBP, "image/webp"))).toEqual(DONE);

    expect(await storedPhoto(user.id)).toMatchObject({ contentType: "image/webp" });
    expect((await userRow(user.id)).image).not.toBe(firstImage);
    expect(await db.select({ userId: userAvatars.userId }).from(userAvatars)).toHaveLength(1);
  });

  it("goes by the file's contents, not the type the browser claims", async () => {
    const user = await factories.createUser();
    signInAs(user);
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

    expect(await uploadProfilePhoto(photoForm(svg, "image/png"))).toEqual({ ok: false, error: "Use a JPG, PNG or WebP photo." });
    expect(await uploadProfilePhoto(photoForm(WEBP, "image/png"))).toEqual(DONE);
    expect(await storedPhoto(user.id)).toMatchObject({ contentType: "image/webp" });
  });

  it("refuses a missing or oversized photo without saving anything", async () => {
    const user = await factories.createUser();
    signInAs(user);
    const huge = new Uint8Array(MAX_AVATAR_BYTES + 1);
    huge.set(PNG);

    expect(await uploadProfilePhoto(new FormData())).toEqual({ ok: false, error: "Pick a photo." });
    expect(await uploadProfilePhoto(photoForm(huge))).toEqual({ ok: false, error: "That photo is too big. Try another one." });
    expect(await storedPhoto(user.id)).toBeUndefined();
    expect((await userRow(user.id)).image).toBeNull();
  });
});

describe("removeProfilePhoto", () => {
  it("deletes the uploaded photo", async () => {
    const user = await factories.createUser();
    signInAs(user);
    await uploadProfilePhoto(photoForm(PNG));

    expect(await removeProfilePhoto()).toEqual(DONE);

    expect(await storedPhoto(user.id)).toBeUndefined();
    expect((await userRow(user.id)).image).toBeNull();
  });

  it("also clears a photo that came from GitHub, and leaves other people's alone", async () => {
    const user = await factories.createUser({ image: "https://avatars.githubusercontent.com/u/1" });
    const other = await factories.createUser();
    signInAs(other);
    await uploadProfilePhoto(photoForm(PNG));
    signInAs(user);

    expect(await removeProfilePhoto()).toEqual(DONE);

    expect((await userRow(user.id)).image).toBeNull();
    expect(await storedPhoto(other.id)).toBeDefined();
  });
});
