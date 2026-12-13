import "server-only";
import { createHash } from "node:crypto";
import { Octokit } from "@octokit/rest";
import type { GitHubConfig } from "@/lib/backup/config";
import type { BackupBundle } from "@/lib/backup/format";
import { BackupError, JSON_SNAPSHOT_PATH, README_PATH, readme, WEEKLY_REPORT_PATH } from "./shared";

const TIMEOUT_MS = 60_000;

/** The sha GitHub reports for a file with this content. */
function gitBlobSha(content: string): string {
  const bytes = Buffer.from(content);
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

const noop = () => {};

function client(config: GitHubConfig) {
  return new Octokit({
    auth: config.token,
    userAgent: "Dailo-Backups",
    request: { signal: AbortSignal.timeout(TIMEOUT_MS) },
    // Octokit logs every non-2xx response as an error, including the expected 404 for new files.
    log: { debug: noop, info: noop, warn: console.warn, error: noop },
  });
}

/** Commits the file unless it already has this content, so unchanged reports don't add commits. */
async function putFile(octokit: Octokit, config: GitHubConfig, path: string, content: string, message: string) {
  const { owner, repo } = config;
  const branch = config.branch || undefined;
  let sha: string | undefined;
  try {
    const { data } = await octokit.rest.repos.getContent({ owner, repo, path, ref: branch });
    if (!Array.isArray(data) && data.type === "file") {
      if (data.sha === gitBlobSha(content)) return;
      sha = data.sha;
    }
  } catch (error) {
    if ((error as { status?: number }).status !== 404) throw error;
  }
  await octokit.rest.repos.createOrUpdateFileContents({
    owner,
    repo,
    path,
    branch,
    sha,
    message,
    content: Buffer.from(content).toString("base64"),
  });
}

function githubError(error: unknown, config: GitHubConfig): BackupError {
  if (error instanceof BackupError) return error;
  const { status, message, response } = error as {
    status?: number;
    message?: string;
    response?: { headers?: Record<string, string | undefined> };
  };
  const repo = `${config.owner}/${config.repo}`;
  switch (status) {
    case 401:
      return new BackupError("GitHub rejected the token. It may have expired or been revoked.");
    case 403:
    case 429:
      if (status === 429 || response?.headers?.["x-ratelimit-remaining"] === "0") {
        return new BackupError("GitHub's rate limit was reached. Try again later.");
      }
      return new BackupError(`The token can't write to ${repo}. Give it Contents: Read and write access to the repository.`);
    case 404:
      return new BackupError(
        `Couldn't find ${repo}${config.branch ? ` with a ${config.branch} branch` : ""}. Check the names and that the token can access the repository.`,
      );
    case 409:
      return new BackupError(`GitHub reported a conflict writing to ${repo}. Try again in a moment.`);
    case 422:
      return new BackupError(`GitHub refused the file: ${message ?? "validation failed"}.`);
  }
  if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) {
    return new BackupError("GitHub didn't respond in time. Try again in a moment.");
  }
  console.error("GitHub backup failed:", error);
  return new BackupError(status ? `GitHub answered with HTTP ${status}.` : "Couldn't reach GitHub. Try again in a moment.");
}

export async function uploadToGitHub(config: GitHubConfig, bundle: BackupBundle): Promise<string> {
  const octokit = client(config);
  try {
    await putFile(octokit, config, JSON_SNAPSHOT_PATH(bundle.date), bundle.json, `Dailo backup ${bundle.date}`);
    for (const report of bundle.reports) {
      await putFile(octokit, config, WEEKLY_REPORT_PATH(report.weekKey), report.markdown, `Dailo weekly report ${report.weekKey}`);
    }
  } catch (error) {
    throw githubError(error, config);
  }
  return `github.com/${config.owner}/${config.repo}`;
}

export async function testGitHub(config: GitHubConfig): Promise<void> {
  try {
    await putFile(client(config), config, README_PATH, readme("backups/json/YYYY-MM-DD.json"), "Add Dailo backups README");
  } catch (error) {
    throw githubError(error, config);
  }
}
