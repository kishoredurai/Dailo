// Creates .env from .env.example and fills in freshly generated secrets.
// Usage: node scripts/generate-env.mjs [--force]
import { createECDH, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const TARGET = ".env";

if (existsSync(TARGET) && !process.argv.includes("--force")) {
  console.error(`${TARGET} already exists. Re-run with --force to overwrite it.`);
  process.exit(1);
}

// Same key format as `web-push generate-vapid-keys`: P-256, base64url encoded.
const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const vapidPrivateKey = Buffer.alloc(32);
const rawPrivateKey = ecdh.getPrivateKey();
rawPrivateKey.copy(vapidPrivateKey, 32 - rawPrivateKey.length);

const secrets = {
  POSTGRES_PASSWORD: randomBytes(24).toString("hex"),
  AUTH_SECRET: randomBytes(32).toString("base64"),
  ENCRYPTION_SECRET: randomBytes(32).toString("hex"),
  CRON_SECRET: randomBytes(24).toString("hex"),
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: ecdh.getPublicKey().toString("base64url"),
  VAPID_PRIVATE_KEY: vapidPrivateKey.toString("base64url"),
};

let content = readFileSync(".env.example", "utf8");
for (const [key, value] of Object.entries(secrets)) {
  content = content.replace(new RegExp(`^${key}=.*$`, "m"), `${key}="${value}"`);
}

writeFileSync(TARGET, content);
console.log(`Wrote ${TARGET} with fresh secrets.`);
