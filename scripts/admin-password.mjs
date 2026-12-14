// Sets the admin's email and password in .env, keeping only a hash of the password.
// Usage: make admin-password, or node scripts/admin-password.mjs [--email you@example.com] [--print]
// --print only shows the hash, for hosts configured without a .env file.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { askEmail, askPassword, hashPassword, readEnvValue, setEnvValues } from "./admin-credentials.mjs";

const TARGET = ".env";
const args = process.argv.slice(2);
const emailArg = args.includes("--email") ? args[args.indexOf("--email") + 1] : undefined;

try {
  if (args.includes("--print")) {
    console.log(await hashPassword(await askPassword()));
    process.exit(0);
  }

  if (!existsSync(TARGET)) throw new Error(`${TARGET} doesn't exist yet. Create it with: make env`);
  const content = readFileSync(TARGET, "utf8");
  const email = await askEmail(emailArg ?? readEnvValue(content, "ADMIN_EMAIL"));
  const hash = await hashPassword(await askPassword());

  writeFileSync(TARGET, setEnvValues(content, { ADMIN_EMAIL: email, ADMIN_PASSWORD_HASH: hash }));
  console.log(`Saved the admin ${email} and a hash of the password in ${TARGET}.`);
  console.log("Restart the app to use them: make restart");
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
