import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { testGitHub, uploadToGitHub } from "@/lib/backup/providers/github";
import { bundle } from "@/lib/backup/test-fixtures";

const config = { token: "ghp_test_token", owner: "kishore", repo: "backups", branch: "" };

type Call = { method: string; path: string; ref: string | null; body: Record<string, unknown> | undefined; authorization: string | null };
type Reply = { status: number; body?: unknown; headers?: Record<string, string> };

/** Fakes the GitHub REST API and records what the provider sent. */
function stubGitHub(reply: (call: Call) => Reply): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init: RequestInit = {}) => {
      const url = new URL(String(input));
      const call: Call = {
        method: init.method ?? "GET",
        path: decodeURIComponent(url.pathname).replace("/repos/kishore/backups/contents/", ""),
        ref: url.searchParams.get("ref"),
        body: init.body ? JSON.parse(String(init.body)) : undefined,
        authorization: new Headers(init.headers).get("authorization"),
      };
      calls.push(call);
      const { status, body, headers } = reply(call);
      return new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json; charset=utf-8", ...headers },
      });
    }),
  );
  return calls;
}

const notFound: Reply = { status: 404, body: { message: "Not Found" } };
const blobSha = (content: string) => createHash("sha1").update(`blob ${Buffer.byteLength(content)}\0${content}`).digest("hex");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("uploadToGitHub", () => {
  it("commits the JSON snapshot and both weekly reports", async () => {
    const calls = stubGitHub((call) => (call.method === "GET" ? notFound : { status: 201, body: {} }));

    await expect(uploadToGitHub(config, bundle)).resolves.toBe("github.com/kishore/backups");

    const puts = calls.filter((call) => call.method === "PUT");
    expect(puts.map((call) => call.path)).toEqual([
      "backups/json/2026-12-13.json",
      "backups/markdown/2026-W49.md",
      "backups/markdown/2026-W50.md",
    ]);
    expect(puts[0].body).toEqual({ message: "Dailo backup 2026-12-13", content: Buffer.from(bundle.json).toString("base64") });
    expect(calls.every((call) => call.authorization?.includes("ghp_test_token"))).toBe(true);
  });

  it("skips files that already have the same content and updates the rest on the chosen branch", async () => {
    const calls = stubGitHub((call) => {
      if (call.method === "PUT") return { status: 200, body: {} };
      if (call.path.endsWith("2026-W49.md")) return { status: 200, body: { type: "file", sha: blobSha(bundle.reports[0].markdown) } };
      if (call.path.endsWith("2026-W50.md")) return { status: 200, body: { type: "file", sha: "0123abc" } };
      return notFound;
    });

    await uploadToGitHub({ ...config, branch: "backups/nightly" }, bundle);

    const puts = calls.filter((call) => call.method === "PUT");
    expect(puts.map((call) => call.path)).toEqual(["backups/json/2026-12-13.json", "backups/markdown/2026-W50.md"]);
    expect(puts[1].body).toMatchObject({ sha: "0123abc", branch: "backups/nightly" });
    expect(calls.filter((call) => call.method === "GET").map((call) => call.ref)).toEqual(Array(3).fill("backups/nightly"));
  });
});

describe("testGitHub", () => {
  it("writes the README to prove the token can write", async () => {
    const calls = stubGitHub((call) => (call.method === "GET" ? notFound : { status: 201, body: {} }));

    await testGitHub(config);

    expect(calls.at(-1)).toMatchObject({ method: "PUT", path: "backups/README.md", body: { message: "Add Dailo backups README" } });
  });

  it.each([
    [401, {}, "GitHub rejected the token"],
    [403, {}, "The token can't write to kishore/backups"],
    [403, { "x-ratelimit-remaining": "0" }, "rate limit"],
    [404, {}, "Couldn't find kishore/backups"],
  ])("explains HTTP %i responses", async (status, headers, message) => {
    stubGitHub((call) => (call.method === "GET" ? notFound : { status, body: { message: "Nope" }, headers }));

    await expect(testGitHub(config)).rejects.toThrow(message);
  });

  it("names the branch when it can't be found", async () => {
    stubGitHub(() => notFound);

    await expect(testGitHub({ ...config, branch: "backups" })).rejects.toThrow("Couldn't find kishore/backups with a backups branch");
  });
});
