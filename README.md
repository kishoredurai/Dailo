# Dailo

A daily work log for people who juggle several projects. Type what you did, see where the week went, get a nudge when you forget, and keep a copy of everything in storage you own.

- **Today**: one entry per project per day, written like a note in paragraphs or bulleted and numbered lists. Swipe an entry left to delete it on a phone.
  - Work can be logged, edited or deleted for any day up to 14 days before or after today (in your time zone). Older entries stay visible but are read-only, and the date picker only offers days in that range. Restoring a backup isn't limited.
- **Quick entry** (<kbd>⌘K</kbd> / <kbd>Ctrl+K</kbd>, or the + button on phones): `Fix invoice export @client-portal #1.5`
  - Time is in hours: `5` is five hours and `0.5` half an hour, and it's shown that way everywhere (`5.5h`). The Hours box is always visible; a new entry on a project starts at 8 hours, and general work or an addition to an entry starts at 0.
  - `@project` picks a project by name; a unique prefix like `@client` is enough.
  - `#hours` adds time from the text: `#5`, `#0.5`, `#1.5h`, or `#45m`, `#1h30m`, `#1:30`. Numbers over 24 stay in the text, so `#123` is left alone.
  - `#blocker` or `#note` anywhere in a line marks that line. While typing it's highlighted; once saved, the entry shows its text first, then its blockers under a **Blockers** heading and its notes under a **Notes** heading (exports use the same layout). The toolbar has buttons for both, plus lists, bold and italic; typing `- ` or `1. ` starts a list.
  - Logging to a project that already has an entry that day adds to that entry.
- **Reports**, with a Week / Month switch:
  - **Week**: a project-by-day matrix with totals, copied or downloaded as Markdown with the week's blockers and notes listed first. Click any logged time, a project's total or a day's total to read the entries behind it and jump to the day or edit them.
  - **Month**: the month at a glance, with each day's time split by project, week totals and the month's share per project. Click a day to read its entries. Weeks are numbered from 1 in every month; a week that runs into the next month is Week 1 of that month.
  - **Download** (top right of both views): the week or month you're looking at, or any custom range of up to 366 days, as Markdown (the same report as above; ranges longer than a week get a per-project table instead of a day-by-day one) or CSV with one row per entry: date, day, project, hours as a plain number, the text, blockers and notes.
- **Projects**: colors and archiving. Deleting a project keeps its entries as general work.
- **Reminders**: a daily push notification, Telegram message or Slack/Discord/webhook post, sent only on days you haven't logged anything.
- **Backups**: nightly JSON and Markdown copies to GitHub, any S3-compatible bucket or Google Cloud Storage, plus a JSON download and restore.
- **Accounts**: sign in with email and password, GitHub or Google.
- **Profile** (account menu → Profile): your display name, a photo (cropped to a square and scaled down in the browser before upload), your time zone, your password, and the GitHub and Google accounts you sign in with.
  - Change your password, optionally signing out your other devices, or add one to an account that started with GitHub or Google.
  - Connect GitHub or Google whatever email they use, and disconnect them as long as another way to sign in is left. Disconnecting needs a sign-in from the last 24 hours.
  - Your email is how you sign in, so only an admin can change it.
- **Users**: admins add people, change their name or email, reset passwords, disable or delete accounts and can close sign-ups. They see how much each person logs, never what. See [Users and admins](#users-and-admins).
- **Installable** as an app on phones and desktops (PWA).

Built with Next.js 16, React 19, Tailwind CSS 4, shadcn/ui, Motion, Drizzle ORM on PostgreSQL 17 and Better Auth.

## Quick start

Everything runs in Docker, so the only requirement is [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine with Compose). You don't need Node.js on your machine.

```bash
make env   # create .env with freshly generated secrets
make up    # start Postgres, apply migrations, run the dev server and the cron container
```

Open [http://localhost:3000](http://localhost:3000) and create an account; the first one becomes the admin. `make help` lists every command.

| Command | What it does |
| --- | --- |
| `make up` / `make down` | Start or stop the development stack |
| `make logs` | Follow the app logs |
| `make test` | Unit tests |
| `make test-integration` | Database tests, run against a separate `dailo_test` database that's created automatically |
| `make typecheck` / `make lint` | TypeScript and ESLint |
| `make build` | Production build, which also catches Cache Components errors |
| `make db-generate` | Create a migration after changing `src/db/schema.ts` |
| `make db-shell` | Open `psql` in the database container |
| `make npm args="install zod"` | Run any npm command inside the container |

## Configuration

`make env` copies `.env.example` to `.env` and generates the database password, auth, encryption and cron secrets and the VAPID keys. Everything else is filled in by hand:

| Variable | Needed for | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Always | Postgres connection string. Hosted databases usually need `?sslmode=require`. Transaction poolers (Neon, Supabase, PgBouncer) work. |
| `APP_URL` | Always | The public URL, such as `https://dailo.example.com`. Sign-in cookies, OAuth callbacks and links in reminders use it. |
| `AUTH_SECRET` | Always | Signs sessions. Changing it signs everyone out. |
| `ENCRYPTION_SECRET` | Always | 64 hex characters. Encrypts saved backup credentials, Telegram chat IDs and webhook URLs. If it changes, people have to enter those again. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Push notifications | Generated by `make env`. New keys mean every device has to turn notifications on again. |
| `VAPID_SUBJECT` | Push notifications | Still the placeholder `mailto:you@example.com` after `make env`. Replace it with a `mailto:` or `https:` address you own; push services use it to contact you about problems. |
| `CRON_SECRET` | Reminders and nightly backups | Callers of `/api/cron/*` must send `Authorization: Bearer <CRON_SECRET>`. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | "Continue with GitHub" | Optional. The button appears once both are set. See [Sign in with GitHub or Google](#sign-in-with-github-or-google). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | "Continue with Google" | Optional, set up the same way. |
| `TELEGRAM_BOT_TOKEN` | Telegram reminders | Optional. One bot (from [@BotFather](https://t.me/BotFather)) messages everyone; each person adds their own chat ID in Settings. |
| `BACKUP_TRUST_USERS` | Private instances | Optional, off by default. See [Backups](#backups). |
| `POSTGRES_PASSWORD` | Production stack | Password of the bundled database in `docker-compose.prod.yml`. Letters and digits only. |

## Sign in with GitHub or Google

Both are optional and independent: set up one, both or neither. Each needs an OAuth app at the provider whose callback URL points back to Dailo. The examples use `http://localhost:3000`; replace it with your `APP_URL` everywhere.

### GitHub

1. Open [GitHub → Settings → Developer settings → OAuth Apps](https://github.com/settings/developers) and click **New OAuth App**. For an organization, use the organization's Settings → Developer settings instead.
2. Fill in:
   - **Application name**: `Dailo`
   - **Homepage URL**: `http://localhost:3000`
   - **Authorization callback URL**: `http://localhost:3000/api/auth/callback/github`
3. Click **Register application**. Copy the **Client ID**, then click **Generate a new client secret** and copy the secret right away; GitHub shows it only once.
4. Add both to `.env`:
   ```bash
   GITHUB_CLIENT_ID="Ov23li…"
   GITHUB_CLIENT_SECRET="…"
   ```

A GitHub OAuth app has a single callback URL, so use a separate app for each address Dailo runs at, such as one for `localhost` and one for production.

### Google

1. Open the [Google Cloud console](https://console.cloud.google.com/) and create a project, or pick an existing one.
2. Go to **Google Auth Platform** (also under APIs & Services → OAuth consent screen). If it asks you to get started, enter `Dailo` as the app name and your email as the support email, choose **External** as the audience, add your contact email and click **Create**.
3. Under **Audience**, a new app is in **Testing**, where only the Google accounts listed as **Test users** can sign in. Add yours (and anyone else's), or click **Publish app** to let any Google account in. Dailo only asks for name, email and photo, which doesn't need Google's review.
4. Under **Clients**, click **Create client**, choose **Web application** and fill in:
   - **Authorized JavaScript origins**: `http://localhost:3000`
   - **Authorized redirect URIs**: `http://localhost:3000/api/auth/callback/google`
5. Click **Create** and copy the client ID and secret into `.env`:
   ```bash
   GOOGLE_CLIENT_ID="1234567890-….apps.googleusercontent.com"
   GOOGLE_CLIENT_SECRET="GOCSPX-…"
   ```

Google only accepts `https` addresses here, apart from `localhost`.

### Turn it on

The app reads `.env` when its container starts, so recreate it:

```bash
docker compose up -d --force-recreate app   # development
make prod-up                                # production
```

The sign-in page then shows **Continue with GitHub** and **Continue with Google**. People who already have an account connect them on their Profile, under Connected accounts. A first sign-in with an email that has no account creates one, unless an admin has closed sign-ups. If the email already belongs to an account and the provider has verified it, the login is added to that account.

## Reminders

Each person picks a time in Settings; the time zone is on their Profile. A cron job runs every 15 minutes and reminds anyone whose time has passed (by up to two hours) and who hasn't logged anything that day. Each person gets at most one reminder per day.

Reminders reach people through any of these channels:

- **Push notifications**: turned on per device in Settings. They need HTTPS (or `localhost`) and the VAPID keys. On iPhone and iPad, Dailo must first be added to the Home Screen (iOS 16.4 or later).
- **Telegram**: needs `TELEGRAM_BOT_TOKEN` on the server.
- **Webhook**: Slack and Discord incoming webhooks work as they are. Other services receive JSON with `event`, `text`, `url` and `date` fields. Only public `https` URLs are accepted.

Something has to call the cron routes:

- **Docker**: the `cron` container in both compose files calls `/api/cron/reminders` every 15 minutes and `/api/cron/backup` at 02:00 UTC.
- **Vercel**: `vercel.json` schedules both routes, and Vercel sends `CRON_SECRET` automatically. The Hobby plan only allows daily cron jobs and rejects the 15-minute reminder schedule. On Hobby, delete that entry from `vercel.json` and use an external scheduler instead.
- **Any external scheduler** (Upstash QStash, cron-job.org, a server's crontab): call the routes with the secret, for example:

```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://dailo.example.com/api/cron/reminders
```

## Backups

In Settings → Backups, each person connects one destination. Saving checks the credentials by writing `backups/README.md`. Every night at 02:00 UTC, or when they press **Back up now**, Dailo writes a JSON snapshot of all their projects and entries, dated in their time zone, and refreshes the Markdown reports for last week and this week.

| Destination | Files | Credentials |
| --- | --- | --- |
| GitHub | `backups/json/YYYY-MM-DD.json`, `backups/markdown/YYYY-Www.md` | A fine-grained token with Contents: Read and write on that one repository |
| S3-compatible (AWS S3, Cloudflare R2, MinIO, …) | `backups/YYYY/MM/DD.json.gz`, `backups/markdown/YYYY-Www.md` | An access key that can write to the bucket; set the endpoint for anything other than AWS |
| Google Cloud Storage | `backups/json/YYYY-MM-DD.json`, `backups/markdown/YYYY-Www.md` | A service account JSON key with the Storage Object User role on the bucket |

GitHub only gets a commit when a file actually changed. Settings shows when the last backup succeeded, or why it failed.

**Restore** (Settings → Backups → A copy on this device) accepts a JSON backup or a `.json.gz` file from S3, up to 8 MB. Restoring only adds what's missing: projects are matched by name and entries that already exist are skipped. An entry for a project and day you already have is appended to that entry unless its text is already there. Nothing is overwritten or deleted. The **Download** button next to it saves the same JSON.

Credentials are encrypted with `ENCRYPTION_SECRET` (AES-256-GCM) and never sent back to the browser; Settings only shows masked previews. Because the server connects to whatever a user enters, untrusted accounts are restricted by default. Custom S3 endpoints must be public `https` addresses, and Google Cloud needs a pasted key. On a private instance where you trust every account, set `BACKUP_TRUST_USERS=true`. This allows plain `http` or private-network S3 endpoints, such as MinIO on your LAN. It also lets Google Cloud use the server's own credentials when no key is given, for example the service account on Cloud Run.

## Users and admins

The first account on a new instance is its admin. On an existing instance, the migration that added roles made the oldest account the admin. Admins open **Users** from the account menu, where they can:

- add people with a password to share with them, as regular users or admins;
- change someone's name or email. They stay signed in, and their password and GitHub or Google sign-ins keep working, but they type the new email from then on;
- reset someone's password, or give one to an account that only uses GitHub or Google;
- make or remove admins, and sign someone out everywhere;
- disable an account, which signs it out and blocks every way of signing in until it's enabled again, or delete it with all its projects and entries;
- turn off **Anyone can create an account**. Then only admins can add people, and a first-time GitHub or Google sign-in is turned away. Existing accounts sign in as usual.

The list shows each person's sign-in methods, when they joined and were last active, and their hours this week and overall. Entries stay private: admins can't open or impersonate other accounts. Admins also can't change their own account there, so nobody can lock themselves out; that's what their Profile is for.

## Deploying

### Self-hosting with Docker

```bash
make env       # or reuse your .env; set APP_URL, VAPID_SUBJECT and anything optional
make prod-up   # build, start Postgres, apply migrations, start the app on port 3000 and the cron container
```

`docker-compose.prod.yml` builds a standalone Next.js server that runs as a non-root user. Settings are read from `.env` when the containers start, so the image itself contains no secrets. Migrations run in a one-off container before the app starts, so updating is `git pull && make prod-up`. The database lives in the `dailo-prod_pgdata` volume, and its password comes from `POSTGRES_PASSWORD` (`make env` generates one). That password only applies when the volume is first created.

Put the app behind an HTTPS reverse proxy such as Caddy, nginx or Traefik. Push notifications, the service worker and installing the app all require HTTPS. Set `APP_URL` to the public address, which sign-in checks requests against. The proxy must also pass the original `Host` header (or `X-Forwarded-Host`), because Next.js rejects form submissions whose origin doesn't match it.

### Vercel

1. Create a Postgres database (Neon, Supabase, …) and apply the migrations from your machine:
   ```bash
   docker compose run --rm --no-deps -e DATABASE_URL="postgresql://…?sslmode=require" app npm run db:migrate
   ```
2. Import the repository into Vercel and add the variables from [Configuration](#configuration), with `APP_URL` set to the production URL.
3. Crons come from `vercel.json`. On the Hobby plan, see [Reminders](#reminders).

## Project layout

```
src/
├── app/
│   ├── (auth)/              login and register
│   ├── (dashboard)/         Today, Reports (weekly, calendar), Projects, Settings, Profile, Users
│   └── api/                 auth, avatars, backup (trigger, export), cron (reminders, backup), reports (export)
├── components/              UI, grouped by page; components/ui holds shadcn/ui
├── db/                      Drizzle schema and connection
└── lib/
    ├── actions/             Server Actions
    ├── queries/             reads used by pages
    ├── backup/              exporter, restore and the GitHub, S3 and GCS providers
    ├── crypto.ts            AES-256-GCM credential vault
    └── push.ts, alerts.ts   Web Push, Telegram and webhooks
drizzle/                     SQL migrations
public/                      manifest.json, sw.js, icons
scripts/                     cron loop, .env generator, icon generator
```
