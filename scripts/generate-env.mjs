// Creates .env from .env.example, fills in freshly generated secrets and asks for the admin.
// Usage: node scripts/generate-env.mjs [--force]
import { createECDH, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { askEmail, askPassword, hashPassword, setEnvValues } from "./admin-credentials.mjs";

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

let content = setEnvValues(readFileSync(".env.example", "utf8"), secrets);

if (process.stdin.isTTY) {
  console.log("The admin is the only account that signs in with a password; everyone else uses Google.");
  const email = await askEmail();
  content = setEnvValues(content, { ADMIN_EMAIL: email, ADMIN_PASSWORD_HASH: await hashPassword(await askPassword()) });
}

writeFileSync(TARGET, content);
console.log(`Wrote ${TARGET} with fresh secrets.`);
if (!process.stdin.isTTY) console.log("Set the admin's email and password with: make admin-password");
