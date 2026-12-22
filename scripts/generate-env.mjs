// Creates .env from .env.example, fills in freshly generated secrets and asks for the admin's email.
// Usage: node scripts/generate-env.mjs [--force]
import { createECDH, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";

const TARGET = ".env";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

if (existsSync(TARGET) && !process.argv.includes("--force")) {
  console.error(`${TARGET} already exists. Re-run with --force to overwrite it.`);
  process.exit(1);
}

/** Sets `KEY="value"` lines in .env content, adding the ones that aren't there yet. */
function setEnvValues(content, values) {
  let result = content;
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}="${value}"`;
    const pattern = new RegExp(`^${key}=.*$`, "m");
    result = pattern.test(result) ? result.replace(pattern, () => line) : `${result.replace(/\n*$/, "\n")}${line}\n`;
  }
  return result;
}

async function askAdminEmail() {
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    for (;;) {
      const email = (await prompt.question("Admin email: ")).trim();
      if (EMAIL.test(email)) return email.toLowerCase();
      console.error(`"${email}" isn't an email address.`);
    }
  } finally {
    prompt.close();
  }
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

if (stdin.isTTY) {
  console.log("The admin signs in with Google like everyone else: enter their Google account's email.");
  content = setEnvValues(content, { ADMIN_EMAIL: await askAdminEmail() });
}

writeFileSync(TARGET, content);
console.log(`Wrote ${TARGET} with fresh secrets.`);
if (!stdin.isTTY) console.log("Set ADMIN_EMAIL in .env to the admin's Google account email.");
