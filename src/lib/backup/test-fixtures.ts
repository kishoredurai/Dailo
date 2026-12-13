import type { BackupBundle } from "@/lib/backup/format";

export const bundle: BackupBundle = {
  date: "2026-12-13",
  json: '{\n  "format": "dailo-backup"\n}\n',
  reports: [
    { weekKey: "2026-W49", markdown: "# Week 49 · Nov 30 – Dec 6, 2026\n" },
    { weekKey: "2026-W50", markdown: "# Week 50 · Dec 7 – 13, 2026\n" },
  ],
};

export const SERVICE_ACCOUNT_KEY = JSON.stringify({
  type: "service_account",
  project_id: "demo-project",
  client_email: "dailo@demo-project.iam.gserviceaccount.com",
  private_key: "-----BEGIN PRIVATE KEY-----\nMIIEvQ\n-----END PRIVATE KEY-----\n",
  token_uri: "https://attacker.example/token",
});
