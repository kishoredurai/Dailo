import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decrypt, decryptJson, encrypt, encryptJson } from "@/lib/crypto";

const KEY = "a".repeat(64);
const USER = "6f1c2c1e-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.stubEnv("ENCRYPTION_SECRET", KEY);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("encrypt / decrypt", () => {
  it("round-trips text, including empty and non-ASCII strings", () => {
    for (const text of ["ghp_secretToken123", "", "naïve – 日本語 🔐"]) {
      expect(decrypt(encrypt(text, USER), USER)).toBe(text);
    }
  });

  it("uses a fresh IV every time and never contains the plaintext", () => {
    const first = encrypt("same secret", USER);
    const second = encrypt("same secret", USER);

    expect(first).not.toBe(second);
    expect(first).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(first).not.toContain("secret");
  });

  it("rejects a value decrypted for another context", () => {
    const payload = encrypt("token", USER);

    expect(() => decrypt(payload, "another-user")).toThrow();
  });

  it("rejects tampered ciphertext or tag", () => {
    const [version, iv, tag, ciphertext] = encrypt("token", USER).split(".");
    const flip = (part: string) => {
      const bytes = Buffer.from(part, "base64url");
      bytes[0] ^= 1;
      return bytes.toString("base64url");
    };

    expect(() => decrypt([version, iv, tag, flip(ciphertext)].join("."), USER)).toThrow();
    expect(() => decrypt([version, iv, flip(tag), ciphertext].join("."), USER)).toThrow();
    expect(() => decrypt([version, iv, tag.slice(0, 8), ciphertext].join("."), USER)).toThrow();
  });

  it("rejects values encrypted under another key", () => {
    const payload = encrypt("token", USER);
    vi.stubEnv("ENCRYPTION_SECRET", "b".repeat(64));

    expect(() => decrypt(payload, USER)).toThrow();
  });

  it("rejects malformed payloads", () => {
    for (const payload of ["", "plain text", "v2.a.b.c", "v1.a.b", "v1.a.b.c.d"]) {
      expect(() => decrypt(payload, USER)).toThrow("Not an encrypted value");
    }
  });

  it("explains how to fix a missing or malformed secret", () => {
    vi.stubEnv("ENCRYPTION_SECRET", "too-short");

    expect(() => encrypt("token", USER)).toThrow(/64 hex characters/);
  });
});

describe("encryptJson / decryptJson", () => {
  it("round-trips objects", () => {
    const config = { token: "ghp_x", owner: "kishore", repo: "backups", branch: "main" };

    expect(decryptJson(encryptJson(config, USER), USER)).toEqual(config);
  });
});
