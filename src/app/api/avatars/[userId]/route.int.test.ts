import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/avatars/[userId]/route";
import { uploadProfilePhoto } from "@/lib/actions/profile";
import type { CurrentUser } from "@/lib/session";
import * as factories from "@/test/factories";
import { signInAs } from "@/test/session";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7, 7];

const fetchPhoto = (userId: string) =>
  GET(new Request(`http://localhost:3000/api/avatars/${userId}`), { params: Promise.resolve({ userId }) });

async function withPhoto(user: CurrentUser) {
  signInAs(user);
  const form = new FormData();
  form.set("photo", new File([new Uint8Array(PNG)], "photo.png", { type: "image/png" }));
  await uploadProfilePhoto(form);
}

describe("GET /api/avatars/[userId]", () => {
  it("serves your own photo as an image that can't run anything", async () => {
    const user = await factories.createUser();
    await withPhoto(user);

    const response = await fetchPhoto(user.id);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(response.headers.get("content-security-policy")).toBe("default-src 'none'");
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual(PNG);
  });

  it("shows admins everyone's photo, and hides other people's from everyone else", async () => {
    const alice = await factories.createUser();
    await withPhoto(alice);
    const admin = await factories.createUser({ role: "admin" });
    const bob = await factories.createUser();

    signInAs(admin);
    expect((await fetchPhoto(alice.id)).status).toBe(200);
    signInAs(bob);
    expect((await fetchPhoto(alice.id)).status).toBe(404);
  });

  it("is a 404 without a photo or a valid id, and a 401 when signed out", async () => {
    const user = await factories.createUser();
    await withPhoto(user);
    const admin = await factories.createUser({ role: "admin" });
    signInAs(admin);

    expect((await fetchPhoto(admin.id)).status).toBe(404);
    expect((await fetchPhoto("not-a-uuid")).status).toBe(404);
    signInAs(null);
    expect((await fetchPhoto(user.id)).status).toBe(401);
  });
});
