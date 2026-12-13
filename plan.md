# ⚡ Dailo — Daily & Weekly Work Tracker

A modern, keyboard-driven, and responsive full-stack web application built to track daily project deliverables, general tasks, and weekly rollups—complete with automated mobile push reminders and multi-cloud backups (**GitHub**, **AWS S3**, and **Google Cloud Storage**).

---

## ✨ Key Features

- **Dual-Track Work Logging:** Separate **Project Works** (linked to specific initiatives/clients with time tracking) from **General Works** (admin, ad-hoc tasks, learning).
- **Daily Focus & Weekly Rollup Views:** Switch smoothly between a daily timeline and an aggregated 7-day weekly matrix with one-click Markdown status export.
- **Fluid, Animated UI:** Built with Tailwind CSS v4, `shadcn/ui`, and **Motion** for shared-element transitions, optimistic updates, and mobile swipe drawers.
- **Authentication & Security:** Full login system (Email/Password + GitHub & Google OAuth) with AES-256-GCM encrypted storage for cloud backup credentials.
- **Automated Mobile Reminders:** Progressive Web App (PWA) with Web Push Notifications (`VAPID`) + optional Telegram/Webhook alerts to remind you to log your daily work at your chosen time.
- **Multi-Target Automated Backups:** Scheduled nightly snapshots or manual one-click exports in both **JSON** (full restore) and **Markdown** (human-readable weekly logs) pushed to:
  - **GitHub Repository** (version-controlled commits)
  - **AWS S3** (or S3-compatible storage like Cloudflare R2 / MinIO)
  - **Google Cloud Storage (GCS Bucket)**

---

## 🛠️ Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js 15+ (App Router, Server Actions, Route Handlers) |
| **Language** | TypeScript |
| **Styling & UI** | Tailwind CSS v4, `shadcn/ui`, Lucide Icons |
| **Animations** | Motion (`motion/react`) |
| **Database & ORM** | PostgreSQL (Neon / Supabase) + Drizzle ORM |
| **Authentication** | Better Auth (or Auth.js v5) |
| **Mobile Reminders** | Web Push API (`web-push`), Service Workers (PWA), Upstash QStash / Vercel Cron |
| **Cloud Backup SDKs** | `@octokit/rest` (GitHub), `@aws-sdk/client-s3` (AWS S3), `@google-cloud/storage` (GCP) |

---

## 🏗️ System Architecture

```text
┌─────────────────────────────────────────────────────────────────┐
│                    Next.js Frontend (PWA)                       │
│  [Daily Focus View]  [Weekly Matrix]  [Cmd+K Quick Entry]       │
│  Service Worker (sw.js) ◄─── Mobile Web Push Notifications      │
└───────────────────────────────┬─────────────────────────────────┘
                                │ Server Actions / API Routes
┌───────────────────────────────▼─────────────────────────────────┐
│                     Next.js Backend Layer                       │
│  • Auth Module (Session / OAuth)                                │
│  • Credential Vault (AES-256-GCM Encryption)                    │
│  • Backup Orchestrator ──► GitHub API | AWS S3 | GCP Storage    │
└───────────────────────────────┬─────────────────────────────────┘
                                │ Drizzle ORM
┌───────────────────────────────▼─────────────────────────────────┐
│                    PostgreSQL Database                          │
│  [users]  [projects]  [work_logs]  [push_subscriptions]         │
└─────────────────────────────────────────────────────────────────┘
🗄️ Database Schema (db/schema.ts)
TypeScript
import { pgTable, uuid, text, timestamp, boolean, integer, pgEnum, jsonb } from 'drizzle-orm/pg-core';

export const workCategoryEnum = pgEnum('work_category', ['PROJECT', 'GENERAL']);
export const taskStatusEnum = pgEnum('task_status', ['TODO', 'IN_PROGRESS', 'DONE']);
export const backupProviderEnum = pgEnum('backup_provider', ['NONE', 'GITHUB', 'S3', 'GCS']);

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  name: text('name'),
  timezone: text('timezone').default('Asia/Kolkata').notNull(),
  
  // Reminder Settings
  reminderEnabled: boolean('reminder_enabled').default(true).notNull(),
  reminderTime: text('reminder_time').default('20:30').notNull(), // 24h format (e.g., 8:30 PM)

  // Backup Settings (Sensitive fields stored encrypted via AES-256-GCM)
  activeBackupProvider: backupProviderEnum('active_backup_provider').default('NONE').notNull(),
  encryptedBackupConfig: text('encrypted_backup_config'), 
  lastBackupAt: timestamp('last_backup_at'),

  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projects = pgTable('projects', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  name: text('name').notNull(),
  colorHex: text('color_hex').default('#3b82f6').notNull(),
  isArchived: boolean('is_archived').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const workLogs = pgTable('work_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  category: workCategoryEnum('category').notNull(),
  title: text('title').notNull(),
  notes: text('notes'),
  status: taskStatusEnum('status').default('DONE').notNull(),
  durationMinutes: integer('duration_minutes').default(0).notNull(),
  workDate: timestamp('work_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  deviceLabel: text('device_label'), // e.g., "Pixel / iPhone Safari PWA"
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
📱 Mobile Reminder Architecture
To deliver reliable mobile notifications without building separate native iOS/Android apps:

Installable PWA (manifest.json + public/sw.js):

Users add the web app to their mobile home screen (supported on Android Chrome and iOS 16.4+ Safari).

Clicking "Enable Mobile Reminders" requests notification permission and saves the browser's PushSubscription object to the push_subscriptions table.

Smart Reminder Cron (/api/cron/reminders):

Runs every 15 minutes via Vercel Cron or Upstash QStash.

Checks which users have reminderEnabled = true, matches their local timezone + reminderTime, and verifies whether they have 0 work logs entered for today.

Dispatches a Web Push payload via web-push:

"📝 Daily Check-in: You haven't logged today's project or general work yet. Tap to add in 10 seconds."

☁️ Multi-Cloud Backup Engine (lib/backup/)
All backup providers consume a standardized BackupBundle (JSON + formatted Markdown weekly rollup). Credentials entered in the UI are encrypted on the server using ENCRYPTION_SECRET before saving to users.encryptedBackupConfig.

1. GitHub Repository (providers/github.ts)
Config: { token: string, owner: string, repo: string, branch: string }

Behavior: Uses @octokit/rest (createOrUpdateFileContents) to commit:

backups/json/YYYY-MM-DD.json

backups/markdown/YYYY-Www.md

2. AWS S3 Bucket (providers/s3.ts)
Config: { bucket: string, region: string, accessKeyId: string, secretAccessKey: string, endpoint?: string }

Behavior: Uses @aws-sdk/client-s3 (PutObjectCommand) to upload gzipped JSON (backups/YYYY/MM/DD.json.gz) and Markdown reports. Also supports Cloudflare R2 and MinIO via custom endpoint.

3. Google Cloud Storage — GCP Bucket (providers/gcs.ts)
Config: { projectId: string, bucketName: string, serviceAccountJson: string } (or Workload Identity Federation / ADC when hosted on GCP Cloud Run).

Behavior: Uses @google-cloud/storage:

TypeScript
import { Storage } from '@google-cloud/storage';

export async function uploadToGCS(config: GCSConfig, filePath: string, content: Buffer | string) {
  const credentials = JSON.parse(config.serviceAccountJson);
  const storage = new Storage({ projectId: config.projectId, credentials });
  const bucket = storage.bucket(config.bucketName);
  const file = bucket.file(filePath);

  await file.save(content, {
    resumable: false,
    contentType: filePath.endsWith('.json') ? 'application/json' : 'text/markdown',
    metadata: { cacheControl: 'no-cache' },
  });
}
📁 Project Directory Structure
Plaintext
workpulse/
├── public/
│   ├── manifest.json            # PWA install manifest
│   └── sw.js                    # Service Worker for mobile push notifications
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx   # Email/Password & OAuth login
│   │   │   └── register/page.tsx
│   │   ├── (dashboard)/
│   │   │   ├── page.tsx         # Daily Focus Workspace
│   │   │   ├── weekly/page.tsx  # Weekly Project & General Rollup
│   │   │   ├── projects/page.tsx
│   │   │   └── settings/page.tsx # Reminder schedule + GitHub/S3/GCS Backup config
│   │   └── api/
│   │       ├── auth/[...all]/route.ts
│   │       ├── backup/trigger/route.ts   # Manual "Backup Now" endpoint
│   │       └── cron/
│   │           ├── backup/route.ts       # Nightly automated cloud backup
│   │           └── reminders/route.ts    # Mobile push reminder dispatcher
│   ├── components/
│   │   ├── motion/              # Reusable Motion wrappers & layout transitions
│   │   ├── quick-entry-modal.tsx # Cmd+K parser (@project #duration)
│   │   └── weekly-matrix.tsx
│   ├── db/
│   │   ├── index.ts
│   │   └── schema.ts
│   └── lib/
│       ├── crypto.ts            # AES-256-GCM encryption for cloud credentials
│       ├── push.ts              # Web Push VAPID helper
│       └── backup/
│           ├── exporter.ts      # Generates JSON & Markdown bundles
│           └── providers/
│               ├── github.ts
│               ├── s3.ts
│               └── gcs.ts
├── drizzle.config.ts
├── .env.example
└── package.json
⚙️ Environment Variables (.env.example)
Code snippet
# Database
DATABASE_URL="postgresql://user:password@host:5432/workpulse?sslmode=require"

# Authentication
AUTH_SECRET="generate-with-openssl-rand-base64-32"
APP_URL="http://localhost:3000"

# Credential Vault Encryption (32-byte hex key)
ENCRYPTION_SECRET="generate-with-openssl-rand-hex-32"

# Mobile Web Push (Generate via: npx web-push generate-vapid-keys)
NEXT_PUBLIC_VAPID_PUBLIC_KEY="your-vapid-public-key"
VAPID_PRIVATE_KEY="your-vapid-private-key"
VAPID_SUBJECT="mailto:you@example.com"

# Cron Security
CRON_SECRET="your-cron-bearer-secret"
🚀 Getting Started & Implementation Phases
Local Setup
Bash
# 1. Clone & install dependencies
git clone [https://github.com/your-username/workpulse.git](https://github.com/your-username/workpulse.git)
cd workpulse
npm install

# 2. Push database schema
npx drizzle-kit push

# 3. Start development server
npm run dev
Build Milestones
Milestone 1 — Auth & Database: Set up PostgreSQL, run Drizzle migrations, and implement login/registration flows with protected dashboard routes.

Milestone 2 — Daily & Weekly Core: Build the task creation modal (@project and #time inline parsing), daily checklist with Motion animations, and weekly SQL rollup queries.

Milestone 3 — Mobile PWA & Push Reminders: Add manifest.json and sw.js, build the device subscription toggle in Settings, and wire up /api/cron/reminders.

Milestone 4 — Multi-Cloud Backup Engine: Implement lib/crypto.ts, build the GitHub, S3, and GCS provider adapters, and add a "Test Connection & Backup Now" button in Settings.