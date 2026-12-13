import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function encryptionKey(): Buffer {
  const secret = process.env.ENCRYPTION_SECRET ?? "";
  if (!/^[0-9a-f]{64}$/i.test(secret)) {
    throw new Error("ENCRYPTION_SECRET must be 64 hex characters (32 bytes). Generate one with: openssl rand -hex 32");
  }
  return Buffer.from(secret, "hex");
}

/**
 * Encrypts with AES-256-GCM as "v1.<iv>.<tag>.<ciphertext>" (base64url parts).
 * `context`, such as the owning user's id, is authenticated but not stored: the value
 * only decrypts with the same context, so a ciphertext copied to another row is useless.
 */
export function encrypt(plaintext: string, context: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, encryptionKey(), iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), ciphertext].map((part) => (typeof part === "string" ? part : part.toString("base64url"))).join(".");
}

/** Throws if the value was tampered with, encrypted under another key or for another context. */
export function decrypt(payload: string, context: string): string {
  const [version, iv, tag, ciphertext, ...rest] = payload.split(".");
  if (version !== VERSION || !iv || !tag || ciphertext === undefined || rest.length > 0) {
    throw new Error("Not an encrypted value");
  }
  const decipher = createDecipheriv(ALGORITHM, encryptionKey(), Buffer.from(iv, "base64url"), {
    authTagLength: TAG_BYTES,
  });
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

export function encryptJson(value: unknown, context: string): string {
  return encrypt(JSON.stringify(value), context);
}

export function decryptJson<T>(payload: string, context: string): T {
  return JSON.parse(decrypt(payload, context)) as T;
}
