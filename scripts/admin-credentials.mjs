// Asks for the admin's email and password, for scripts/admin-password.mjs and scripts/generate-env.mjs.
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { hashPassword } from "better-auth/crypto";

// Same limits as src/lib/passwords.ts.
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function ask(question) {
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    return (await prompt.question(question)).trim();
  } finally {
    prompt.close();
  }
}

/** Reads a line without echoing it. */
function askHidden(question) {
  return new Promise((resolve) => {
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    let value = "";
    const finish = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off("data", onData);
      stdout.write("\n");
    };
    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") {
          finish();
          resolve(value);
          return;
        }
        if (char === "\u0003") {
          finish();
          process.exit(130);
        }
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on("data", onData);
  });
}

async function readPipedPassword() {
  let input = "";
  for await (const chunk of stdin) input += chunk;
  return input.replace(/\r?\n$/, "");
}

export function checkEmail(email) {
  if (!EMAIL.test(email)) throw new Error(`"${email}" isn't an email address.`);
  return email.toLowerCase();
}

function checkPassword(password) {
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
  if (password.length > MAX_PASSWORD_LENGTH) throw new Error(`Use at most ${MAX_PASSWORD_LENGTH} characters.`);
  return password;
}

/** Asks in a terminal; piped input is taken as the password, for scripts. */
export async function askPassword() {
  if (!stdin.isTTY) return checkPassword(await readPipedPassword());
  for (;;) {
    const password = await askHidden("Admin password: ");
    try {
      checkPassword(password);
    } catch (error) {
      console.error(error.message);
      continue;
    }
    if ((await askHidden("Type it again: ")) === password) return password;
    console.error("The passwords don't match. Try again.");
  }
}

/** `current` is kept when the person just presses Enter. */
export async function askEmail(current) {
  if (!stdin.isTTY) {
    if (!current) throw new Error("Pass the admin's email with --email you@example.com.");
    return checkEmail(current);
  }
  for (;;) {
    const answer = (await ask(current ? `Admin email [${current}]: ` : "Admin email: ")) || current;
    try {
      return checkEmail(answer ?? "");
    } catch (error) {
      console.error(error.message);
    }
  }
}

export { hashPassword };

/** Sets `KEY="value"` lines in .env content, adding the ones that aren't there yet. */
export function setEnvValues(content, values) {
  let result = content;
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}="${value}"`;
    const pattern = new RegExp(`^${key}=.*$`, "m");
    result = pattern.test(result) ? result.replace(pattern, () => line) : `${result.replace(/\n*$/, "\n")}${line}\n`;
  }
  return result;
}

/** The value of `KEY=...` in .env content, without quotes. */
export function readEnvValue(content, key) {
  const match = content.match(new RegExp(`^${key}=(.*)$`, "m"));
  return match?.[1].trim().replace(/^(["'])(.*)\1$/, "$2") || undefined;
}
