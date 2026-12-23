# Dailo

A daily work log for people who juggle several projects. Type what you did, see where the week went, get a nudge when you forget, and keep a copy of everything in storage you own.

![Dailo's Today page in the dark theme: a week strip, the day's totals, and entries for three projects and general work, one with a blocker and one with a note](docs/screenshots/today-dark.webp)

More in [Screenshots](#screenshots); the latest changes are in [What's new](#whats-new).

- **Today**: one entry per project per day, written like a note in paragraphs or bulleted and numbered lists. Swipe an entry left to delete it on a phone.
  - Work can be logged, edited or deleted for any day up to 14 days before or after today (in your time zone). Older entries stay visible but are read-only, and the date picker only offers days in that range. Restoring a backup isn't limited.
- **Quick entry** (<kbd>⌘K</kbd> / <kbd>Ctrl+K</kbd>, or the + button on phones): `Fix invoice export @client-portal #1.5`
  - Time is in hours: `5` is five hours and `0.5` half an hour, and it's shown that way everywhere (`5.5h`). The Hours box is always visible; a new entry on a project starts at 8 hours, and general work or an addition to an entry starts at 0.
  - `@project` picks a project by name; a unique prefix like `@client` is enough.
  - `#hours` adds time from the text: `#5`, `#0.5`, `#1.5h`, or `#45m`, `#1h30m`, `#1:30`. Numbers over 24 stay in the text, so `#123` is left alone.
  - `#blocker` or `#note` anywhere in a line marks that line. While typing it's highlighted; once saved, the entry shows its text first, then its blockers under a **Blockers** heading and its notes under a **Notes** heading (exports use the same layout). The toolbar has buttons for both, plus lists, bold and italic; typing `- ` or `1. ` starts a list.
  - Logging to a project that already has an entry that day adds to that entry.
- **Offline changes**: work logged, edited or deleted while offline, or while Dailo can't be reached, is kept on the device (even if you close the tab) and synced on its own once Dailo is reachable again with the app open. Waiting entries are marked "Waiting to sync", and the header shows what's still to go.
  - Nothing is overwritten: if an entry was changed or deleted on another device in the meantime, you see both versions and pick the one to keep. A change that can't be saved, such as one to a day that has left the 14-day window, stays listed to edit or discard.
  - Signing out with changes still waiting asks first, since it deletes them from the device. Opening Dailo or switching pages still needs a connection.
- **Reports**, with a Week / Month switch:
  - **Week**: a project-by-day matrix with totals, copied or downloaded as Markdown with the week's blockers and notes listed first. Click any logged time, a project's total or a day's total to read the entries behind it and jump to the day or edit them.
  - **Month**: the month at a glance, with each day's time split by project, week totals and the month's share per project. Click a day to read its entries. Weeks are numbered from 1 in every month; a week that runs into the next month is Week 1 of that month.
  - **Download** (top right of both views): the week or month you're looking at, or any custom range of up to 366 days, as Markdown (the same report as above; ranges longer than a week get a per-project table instead of a day-by-day one) or CSV with one row per entry: date, day, project, hours as a plain number, the text, blockers and notes.
- **Projects**: colors and archiving. Deleting a project keeps its entries as general work.
- **Reminders**: a daily push notification, Telegram message or Slack/Discord/webhook post, sent only on days you haven't logged anything.
- **Backups**: nightly JSON and Markdown copies to GitHub, any S3-compatible bucket, Google Cloud Storage or the server's own bucket, plus a JSON download and restore.
- **Accounts**: everyone signs in with Google, including the one admin, whose email is set in `.env`. Keycloak or any other OpenID Connect provider can be a second way in, working just like Google. There are no passwords.
- **Profile** (account menu → Profile): your display name, a photo (cropped to a square and scaled down in the browser before upload), your time zone and the accounts you sign in with.
  - Once the admin turns them on, connect the SSO provider (such as Keycloak) or GitHub to sign in with them too. GitHub never creates an account, so people join with Google or the SSO provider first. Disconnecting needs a sign-in from the last 24 hours, and your last Google or SSO login stays connected.
  - Your email is how you sign in, so only the admin can change it. The admin's own email is changed in `.env`.
- **Users**: the admin adds people by email, changes their name or email, disables or deletes accounts, can close sign-ups and turns sign-in with the SSO provider or GitHub on and off. They see how much each person logs, never what. See [Users and admins](#users-and-admins).
- **Look and feel**: a light theme and a midnight-blue dark theme, or whichever the system uses. Switching sweeps the new theme across the screen from the theme button. Cards, rows and buttons react to hover (or to a tap on phones), totals count up, charts grow in and empty pages get small animated illustrations. The sign-in page has a 3D logo that turns slowly and leans toward the mouse, and the welcome screen after signing in spins it once. When the system asks for reduced motion, all of this stays still.
- **Installable** as an app on phones and desktops (PWA).

## Screenshots

All of them use made-up demo data.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/quick-entry.webp" width="100%" alt="The Log work box with the Data pipeline project picked, Hours set to 2, and a second line ending in #blocker highlighted in red">
      <br><b>Quick entry</b> (<kbd>⌘K</kbd>): <code>@data</code> picked the project, <code>#2</code> set the hours and <code>#blocker</code> marks the line.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/offline.webp" width="100%" alt="The Today page while offline: a Hiring entry marked Waiting to sync, and the header's Offline, 1 waiting panel listing that change">
      <br><b>Offline</b>: a new entry waits on the device, marked "Waiting to sync", and the header lists what's still to go.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/weekly-report.webp" width="100%" alt="The Week report: totals, each project's share of the time, and a project-by-day table of hours">
      <br><b>Week report</b>: hours by project and day. Click any of them to read the entries behind it.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/monthly-report.webp" width="100%" alt="The Month report: a calendar where each day shows its total and a bar split by project, with week totals on the right">
      <br><b>Month report</b>: each day's time split by project, with week totals.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/users.webp" width="100%" alt="The Users page: switches for sign-ups, Keycloak and GitHub, and five people with how they sign in, their hours and when they were last active">
      <br><b>Users</b> (admin only): how each person signs in and how much they log, never what.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/sign-in.webp" width="100%" alt="The sign-in page: the 3D Dailo logo above the Continue with Google and Continue with Keycloak buttons">
      <br><b>Sign-in</b> with Google, plus Keycloak once the admin turns it on.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/today-light.webp" width="100%" alt="The Today page in the light theme">
      <br><b>Light theme</b>, or follow the system.
    </td>
    <td width="50%" valign="top">
      <div align="center">
        <img src="docs/screenshots/phone-dark.webp" width="36%" alt="Today on a phone in the dark theme, with a tab bar and a + button at the bottom">
        <img src="docs/screenshots/phone-light.webp" width="36%" alt="Today on a phone in the light theme">
      </div>
      <b>Phones</b>: a tab bar, with + for quick entry.
    </td>
  </tr>
</table>

## What's new

### December 23, 2026

- **Offline changes**: work logged, edited or deleted while offline waits on the device and syncs by itself once Dailo can be reached again. A save that gets sent twice, say after the connection dropped mid-save, counts once. Nothing is overwritten: if an entry changed on another device in the meantime, you pick the version to keep.
- **Google sign-in for everyone, the admin too**: the admin is the Google account of `ADMIN_EMAIL`, and passwords are gone.
- **Keycloak or any other OpenID Connect provider** as a second way in, working like Google, with a switch for it in Users. GitHub sign-in got a switch there too.
- **A new look**: the midnight dark theme with a slow glow drifting behind every page, a theme switch that sweeps across the screen, hover and press effects everywhere, numbers that count up, charts that grow in, animated empty states, and the 3D logo on the sign-in and welcome screens.

Upgrading from an earlier version: set up [Google sign-in](#sign-in-with-google) first, because until the admin turns on another provider it's the only way in. A migration deletes the stored password hashes, `ADMIN_PASSWORD_HASH` and `make admin-password` are gone, and a leftover `ADMIN_PASSWORD_HASH` only logs a warning.

### December 15, 2026

- **Images from GitHub Actions**: pushes to `main`, `v*` tags and pull requests run lint, the type check and all the tests. Builds of `main` and `v*` tags then publish the production image to GHCR. See [Images from GitHub Actions](#images-from-github-actions).
- **Ready for Kubernetes**: health probes, a migration script for a Job or init container, a non-root image that works with a read-only root filesystem, and rolling updates that reload open browsers instead of mixing versions. See [Kubernetes](#kubernetes).

## Tech stack

| Area | What Dailo uses |
| --- | --- |
| Framework | [Next.js 16](https://nextjs.org) (App Router, Turbopack, Cache Components, Server Actions, standalone output), React 19 and TypeScript 5 |
| UI | [Tailwind CSS 4](https://tailwindcss.com), [shadcn/ui](https://ui.shadcn.com) on [Radix UI](https://www.radix-ui.com), [Lucide](https://lucide.dev) icons, [Motion](https://motion.dev) animations, [Sonner](https://sonner.emilkowal.ski) toasts, [cmdk](https://cmdk.paco.me) for quick entry and the time zone picker, [Vaul](https://vaul.emilkowal.ski) drawers on phones, [React DayPicker](https://daypicker.dev) and the Geist font. [three.js](https://threejs.org) draws the 3D logo and is only downloaded by the sign-in and welcome screens; the theme switch uses the View Transitions API |
| Entry editor | [Tiptap 3](https://tiptap.dev) with its Markdown extension for writing entries, and [marked](https://marked.js.org) for showing them |
| Data | [PostgreSQL 17](https://www.postgresql.org), [Drizzle ORM](https://orm.drizzle.team) and Drizzle Kit for the schema and migrations, the [postgres.js](https://github.com/porsager/postgres) driver, and [Zod 4](https://zod.dev) for validation |
| Sign-in | [Better Auth](https://www.better-auth.com): Google, GitHub and OpenID Connect (Keycloak, Authentik and the like) sign-in, sessions stored in Postgres, and the admin tools |
| Reminders | Web Push with [web-push](https://github.com/web-push-libs/web-push) (VAPID) and a service worker, the Telegram Bot API, and Slack, Discord or any webhook |
| Backups | [Octokit](https://github.com/octokit/rest.js) for GitHub, the AWS SDK's S3 client for S3, R2 and MinIO, and Google's [Cloud Storage client](https://github.com/googleapis/nodejs-storage). Saved credentials are encrypted with AES-256-GCM from Node's `crypto` |
| Testing | [Vitest 5](https://vitest.dev) for unit tests and for integration tests against a real Postgres, ESLint 10 with Next.js's rules, and TypeScript's type check |
| Running and deploying | Docker and Docker Compose on Node.js 24, a Makefile, GitHub Actions publishing images to GHCR, Kubernetes, or Vercel with Vercel Cron |
| Installable app | A web app manifest, a hand-written service worker, and icons generated with [sharp](https://sharp.pixelplumbing.com) |
| Offline changes | A queue per user in `localStorage`, sent to `/api/sync` by one tab at a time through the Web Locks API |

## Quick start

Everything runs in Docker, so the only requirement is [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine with Compose). You don't need Node.js on your machine.

```bash
make env   # create .env with freshly generated secrets, and choose the admin's email
make up    # start Postgres, apply migrations, run the dev server and the cron container
```

Everyone signs in with Google, the admin too, so [set up Google sign-in](#sign-in-with-google) next. Then open [http://localhost:3000](http://localhost:3000) and continue with the admin's Google account. `make help` lists every command.

| Command | What it does |
| --- | --- |
| `make up` / `make down` | Start or stop the development stack |
| `make restart` | Recreate the app container so it reads `.env` again |
| `make logs` | Follow the app logs |
| `make test` | Unit tests |
| `make test-integration` | Database tests, run against a separate `dailo_test` database that's created automatically |
| `make typecheck` / `make lint` | TypeScript and ESLint |
| `make build` | Production build, which also catches Cache Components errors |
| `make db-generate` | Create a migration after changing `src/db/schema.ts` |
| `make db-shell` | Open `psql` in the database container |
| `make npm args="install zod"` | Run any npm command inside the container |

## Configuration

`make env` copies `.env.example` to `.env`, generates the database password, auth, encryption and cron secrets and the VAPID keys, and asks for the admin's email. Everything else is filled in by hand:

| Variable | Needed for | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Always | Postgres connection string. Hosted databases usually need `?sslmode=require`. Transaction poolers (Neon, Supabase, PgBouncer) work. |
| `APP_URL` | Always | The public URL, such as `https://dailo.example.com`. Sign-in cookies, OAuth callbacks and links in reminders use it. |
| `AUTH_SECRET` | Always | Signs sessions. Changing it signs everyone out. |
| `ADMIN_EMAIL` | Always | The admin account, which signs in with this email's Google account. `make env` asks for it. See [Users and admins](#users-and-admins). |
| `ADMIN_NAME` | Optional | The admin's name when the account is created. Without it they're called Admin until they change it on their Profile. |
| `ENCRYPTION_SECRET` | Always | 64 hex characters. Encrypts saved backup credentials, Telegram chat IDs and webhook URLs. If it changes, people have to enter those again. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Push notifications | Generated by `make env`. New keys mean every device has to turn notifications on again. |
| `VAPID_SUBJECT` | Push notifications | Still the placeholder `mailto:you@example.com` after `make env`. Replace it with a `mailto:` or `https:` address you own; push services use it to contact you about problems. |
| `CRON_SECRET` | Reminders and nightly backups | Callers of `/api/cron/*` must send `Authorization: Bearer <CRON_SECRET>`. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Signing in | Everyone signs in with Google, the admin too. "Continue with Google" appears once both are set. See [Sign in with Google](#sign-in-with-google). |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | "Continue with GitHub" | Optional, set up the same way. The admin then turns GitHub sign-in on in Users, and people connect GitHub on their Profile before they can sign in with it. |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | "Continue with Keycloak" | Optional. Keycloak or any other OpenID Connect provider, which the admin then turns on in Users. It works like Google. See [Keycloak and other OpenID Connect providers](#keycloak-and-other-openid-connect-providers-optional). |
| `OIDC_NAME` | Optional | What the button, Profile and Users call that provider, such as `Keycloak`. Without it they say SSO. |
| `TELEGRAM_BOT_TOKEN` | Telegram reminders | Optional. One bot (from [@BotFather](https://t.me/BotFather)) messages everyone; each person adds their own chat ID in Settings. |
| `BACKUP_GCS_BUCKET`, `BACKUP_GCS_PREFIX` | "This server's bucket" | Optional. A Google Cloud Storage bucket that the server writes with its own Google credentials, each account in its own folder, plus an optional folder for all of them. See [This server's bucket](#this-servers-bucket). |
| `BACKUP_TRUST_USERS` | Private instances | Optional, off by default. See [Backups](#backups). |
| `POSTGRES_PASSWORD` | Production stack | Password of the bundled database in `docker-compose.prod.yml`. Letters and digits only. |

## Sign in with Google

Everyone signs in with Google, the admin included, so set it up first. Keycloak (or another OpenID Connect provider) and GitHub are optional and work the same way. Each needs an OAuth app at the provider whose callback URL points back to Dailo. The examples use `http://localhost:3000`; replace it with your `APP_URL` everywhere.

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

### GitHub (optional)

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

### Keycloak and other OpenID Connect providers (optional)

Dailo can also sign people in with your own identity provider: Keycloak, Authentik, Authelia, Zitadel, Okta, Microsoft Entra ID or anything else that speaks OpenID Connect. It uses one at a time; change the variables to switch.

In Keycloak:

1. Pick your realm, open **Clients** and click **Create client**. Keep **OpenID Connect** as the type and enter `dailo` as the **Client ID**.
2. Turn on **Client authentication** and keep **Standard flow** as the only flow.
3. Fill in:
   - **Valid redirect URIs**: `http://localhost:3000/api/auth/callback/oidc`
   - **Web origins**: `http://localhost:3000`
4. Save, copy the secret from the **Credentials** tab, and add everything to `.env`:
   ```bash
   OIDC_ISSUER="https://keycloak.example.com/realms/myrealm"
   OIDC_CLIENT_ID="dailo"
   OIDC_CLIENT_SECRET="…"
   OIDC_NAME="Keycloak"
   ```

Other providers work the same way: create a confidential client (often called a web application) with the redirect URI above, and set `OIDC_ISSUER` to the issuer URL, which is the address in front of `/.well-known/openid-configuration`. For Authentik that's `https://authentik.example.com/application/o/<app slug>/`. `OIDC_NAME` is what the button says, as in **Continue with Keycloak**.

Good to know:

- The Dailo server fetches the provider's settings and signing keys from `OIDC_ISSUER`, so it must be able to reach that address. If it can't when the app starts, it tries again at the next sign-in; the app logs say why it failed.
- Dailo only accepts emails the provider has verified. In Keycloak, turn on **Email verified** for each user, or have people verify their email there.
- Signing out of Dailo doesn't sign people out of the provider, just as with Google.
- The provider is trusted like Google: a sign-in whose verified email matches an account signs in to it, the admin's included. Anyone who can give themselves that email at the provider gets in as that person, so only connect a provider whose emails you control.

### Turn it on

The app reads `.env` when its container starts, so recreate it:

```bash
make restart   # development
make prod-up   # production
```

The sign-in page then shows **Continue with Google**. A first Google sign-in creates an account, unless the admin has closed sign-ups; people the admin added get in either way. If the email already belongs to an account, such as the admin's, the Google login joins it.

The SSO provider stays off until the admin turns on **Sign in with Keycloak** (named after `OIDC_NAME`) in Users; the switch needs the three `OIDC_` values. Then the sign-in page also shows **Continue with Keycloak**, which works like Google: a first sign-in creates an account, unless sign-ups are closed, and a verified email that matches an account signs in to it. People can also connect it on their Profile, whatever email they have there. Turn it on before you ever remove Google's values, or nobody can sign in to do it.

GitHub stays off until the admin turns on **Sign in with GitHub** in Users; the switch needs both GitHub values. It never creates an account, and never joins one just because the email matches: people sign in with Google or the SSO provider, connect GitHub on their Profile under Connected accounts, and from then on can continue with either.

Turning a switch off again stops that provider's sign-ins and new connections; connected accounts stay listed on Profiles, where people can disconnect them.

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
| This server's bucket | `users/<user id>/backups/json/YYYY-MM-DD.json`, `users/<user id>/backups/markdown/YYYY-Www.md` | None: the server's own. Only offered when `BACKUP_GCS_BUCKET` is set |
| GitHub | `backups/json/YYYY-MM-DD.json`, `backups/markdown/YYYY-Www.md` | A fine-grained token with Contents: Read and write on that one repository |
| S3-compatible (AWS S3, Cloudflare R2, MinIO, …) | `backups/YYYY/MM/DD.json.gz`, `backups/markdown/YYYY-Www.md` | An access key that can write to the bucket; set the endpoint for anything other than AWS |
| Google Cloud Storage | `backups/json/YYYY-MM-DD.json`, `backups/markdown/YYYY-Www.md` | A service account JSON key with the Storage Object User role on the bucket |

GitHub only gets a commit when a file actually changed. Settings shows when the last backup succeeded, or why it failed.

**Restore** (Settings → Backups → A copy on this device) accepts a JSON backup or a `.json.gz` file from S3, up to 8 MB. Restoring only adds what's missing: projects are matched by name and entries that already exist are skipped. An entry for a project and day you already have is appended to that entry unless its text is already there. Nothing is overwritten or deleted. The **Download** button next to it saves the same JSON.

Credentials are encrypted with `ENCRYPTION_SECRET` (AES-256-GCM) and never sent back to the browser; Settings only shows masked previews. Because the server connects to whatever a user enters, untrusted accounts are restricted by default. Custom S3 endpoints must be public `https` addresses, and Google Cloud needs a pasted key. On a private instance where you trust every account, set `BACKUP_TRUST_USERS=true`. This allows plain `http` or private-network S3 endpoints, such as MinIO on your LAN. It also lets Google Cloud use the server's own credentials for any bucket a user names, when no key is given. With sign-ups open, use [This server's bucket](#this-servers-bucket) for that instead.

### This server's bucket

When Dailo runs on Google Cloud (GKE, a VM, Cloud Run), it can back people up to a bucket of yours using the server's own Google credentials, so nobody needs a key:

```bash
BACKUP_GCS_BUCKET="acme-dailo-backups"
BACKUP_GCS_PREFIX="dailo"   # optional: a folder for all of Dailo's files in that bucket
```

Settings → Backups then offers **This server** first. It's opt-in: only people who pick it are backed up there, each into `dailo/users/<their user id>/` and nowhere else. Nobody can pick another bucket or folder this way. Settings shows each person their folder, and each JSON snapshot names the account's email.

The server's service account needs the **Storage Object User** role (`roles/storage.objectUser`) on the bucket. Storage Object Creator isn't enough, because each backup replaces that day's snapshot and the week's report. The credentials come from wherever Google's client libraries find them: Workload Identity on GKE, the VM's service account, or a key file at `GOOGLE_APPLICATION_CREDENTIALS`. A VM or GKE node pool that uses its own service account also needs the Storage **read/write** access scope; the default scope is read-only. If something is missing, **Save and test** says which part.

Anyone who can read the bucket can read everyone's backups there. People can't download from the bucket themselves; to restore, they use their own **Download** copy or ask you for a snapshot from their folder and restore it in Settings. If you later remove `BACKUP_GCS_BUCKET`, their nightly backups fail with a message asking them to pick another destination.

## Users and admins

Dailo has exactly one admin, and `.env` decides who it is:

- `ADMIN_EMAIL` is the admin's email. They sign in with that email's Google account, like everyone else, or with the SSO provider while it's on; there are no passwords. `make env` asks for it.
- Every time the app starts, it creates the admin account if it doesn't exist, enables it and makes it the only admin. Until the admin first signs in, the account has no Google login; their first Google sign-in with `ADMIN_EMAIL` joins it.
- Changing `ADMIN_EMAIL` (then `make restart`) moves the admin account, with its entries, to the new email. The accounts that signed in to it before are disconnected and their sessions end, so only the new email's Google account gets in. If someone already signs in with the new email, they become the admin instead and the old admin becomes a regular user.

The admin opens **Users** from the account menu, where they can:

- add people by the email they sign in with. They can sign in with Google (or the SSO provider, while it's on) right away, even while sign-ups are closed;
- change someone's name or email. They stay signed in, and the logins they already use keep working;
- sign someone out everywhere;
- disable an account, which signs it out and blocks signing in until it's enabled again, or delete it with all its projects and entries;
- turn off **Anyone can join with Google** (with the SSO provider on, **Anyone can join with Google or Keycloak**). Then only people the admin added get in, and a first sign-in from anyone else is turned away. Existing accounts sign in as usual;
- turn **Sign in with Keycloak** on or off. It's off at first and needs the provider set up (see [Keycloak and other OpenID Connect providers](#keycloak-and-other-openid-connect-providers-optional)). While it's on, it works like Google;
- turn **Sign in with GitHub** on or off. It's off at first and needs GitHub set up (see [GitHub](#github-optional)). While it's on, people connect GitHub on their Profile and can then sign in with it.

The list shows how each person signs in, when they joined and were last active, and their hours this week and overall. Entries stay private: the admin can't open or impersonate other accounts. The admin's own account can't be changed there; that's what their Profile and `.env` are for.

## Deploying

### Self-hosting with Docker

```bash
make env       # or reuse your .env; set APP_URL, VAPID_SUBJECT, the admin and anything optional
make prod-up   # build, start Postgres, apply migrations, start the app on port 3000 and the cron container
```

`docker-compose.prod.yml` builds a standalone Next.js server that runs as a non-root user. Settings are read from `.env` when the containers start, so the image itself contains no secrets. Migrations run in a one-off container before the app starts, so updating is `git pull && make prod-up`. The database lives in the `dailo-prod_pgdata` volume, and its password comes from `POSTGRES_PASSWORD` (`make env` generates one). That password only applies when the volume is first created.

Put the app behind an HTTPS reverse proxy such as Caddy, nginx or Traefik, running in its own container rather than inside the app's image. Push notifications, the service worker and installing the app all require HTTPS. Set `APP_URL` to the public address, which sign-in checks requests against. The proxy must:

- pass the original `Host` header (or `X-Forwarded-Host`), because Next.js rejects form submissions whose origin doesn't match it;
- accept request bodies up to 9 MB, because restoring a backup uploads the file;
- pass responses through without buffering them, so pages can stream.

Caddy and Traefik do all three out of the box. nginx needs `proxy_set_header Host $host;`, `client_max_body_size 10m;` and `proxy_buffering off;`.

### Images from GitHub Actions

`.github/workflows/ci.yml` runs on every push to `main`, every `v*` tag, every pull request, and when you start it by hand from the Actions tab. It runs lint, the type check, the unit tests and the integration tests against Postgres 17. When those pass, it builds the production image and publishes it to the GitHub Container Registry as `ghcr.io/<owner>/<repo>`, in lowercase:

| Tag | Points at |
| --- | --- |
| `latest`, `main` | The newest commit on `main` |
| `sha-<short commit>` | One commit. Deploy these, so every rollout is a new image |
| `1.4.2`, `1.4` | The release tagged `v1.4.2` |

Only `main` and `v*` tags publish. Pull requests, and manual runs on other branches, build the image without publishing it, so the registry only holds tested builds of `main` and of releases, all from the Dockerfile's production stage. Each image comes with a provenance attestation, which GHCR lists as `unknown/unknown`: it's build metadata, not a second image.

The workflow only uses the built-in `GITHUB_TOKEN`, so there are no secrets to add. A public package pulls without credentials; if yours is private (you can change that in its settings), give the cluster an image pull secret made from a token with `read:packages`. Images are built for `linux/amd64`; for Arm nodes, add `linux/arm64` to `platforms` in the workflow. On a self-hosted runner, both jobs need Docker: the tests start Postgres as a service container, and the image is built with Buildx.

### Kubernetes

The production image (`docker build --target runner .`, or one from [GitHub Actions](#images-from-github-actions)) runs anywhere Kubernetes does, including GKE and clusters on Compute Engine VMs. It holds no configuration, so one image serves every environment. What a deployment needs:

- **Configuration**: the variables from [Configuration](#configuration) as environment variables, with the secrets in a Secret. `DATABASE_URL` points at your Postgres, such as Cloud SQL. Leave `HOSTNAME` unset: the image already listens on `0.0.0.0:3000`.
- **Migrations**: run `node scripts/migrate.mjs` from the same image, with the same variables, before each release starts. A Job or an init container both work. Runs that overlap wait for each other, and a run with nothing to apply exits right away.
- **Probes**: liveness `GET /api/health` and readiness `GET /api/health/ready`, both on port 3000. Readiness returns 503 while the database can't be reached; it waits up to 3 seconds for it, so give the probe a `timeoutSeconds` of 5. Liveness doesn't check the database, so an outage there doesn't restart pods.
- **Cron**: two CronJobs that call the Service, so each run happens once however many replicas there are. Use `concurrencyPolicy: Forbid` and any image with curl:

  | Schedule (UTC) | Command |
  | --- | --- |
  | `*/15 * * * *` | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://dailo:3000/api/cron/reminders` |
  | `0 2 * * *` | `curl -fsS --max-time 900 -H "Authorization: Bearer $CRON_SECRET" http://dailo:3000/api/cron/backup` |

- **HTTPS**: an Ingress or Gateway with TLS for `APP_URL`. Like the [reverse proxy for Docker](#self-hosting-with-docker), it must pass the original `Host` header, accept 9 MB request bodies and not buffer responses. k3s's built-in Traefik does all three as it is, and cert-manager can issue the certificate. Avoid the community ingress-nginx controller: it was retired in March 2026 and no longer gets security fixes.
- **Security context**: the image runs as user 1000 and works with `runAsNonRoot: true`, `allowPrivilegeEscalation: false` and all capabilities dropped. With `readOnlyRootFilesystem: true`, mount `emptyDir` volumes at `/app/.next/cache` and `/tmp`.
- **Rolling updates**: on SIGTERM the server finishes the requests it has and exits. A `preStop` sleep of about 5 seconds lets the Service stop routing to the pod first. Sessions, avatars and settings live in Postgres, so any number of replicas can run. Images from CI are built with `NEXT_DEPLOYMENT_ID` set to the commit (pass `--build-arg NEXT_DEPLOYMENT_ID=<commit SHA>` when building yourself). During a rollout, browsers that loaded the previous release then reload instead of mixing old and new code.
- **Backups to your bucket**: set `BACKUP_GCS_BUCKET` (see [This server's bucket](#this-servers-bucket)) and give the pods' identity `roles/storage.objectUser` on it. With Workload Identity on GKE, grant it to the Kubernetes service account directly:

  ```bash
  gcloud storage buckets add-iam-policy-binding gs://acme-dailo-backups --role=roles/storage.objectUser \
    --member="principal://iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/PROJECT_ID.svc.id.goog/subject/ns/NAMESPACE/sa/KSA_NAME"
  ```

  Without Workload Identity, pods use the service account of the node or VM, through its metadata server. Grant that account the role instead. Its access scopes must include Storage read/write (`storage-rw` or `cloud-platform`), which the default scopes don't, and no NetworkPolicy may block `169.254.169.254`.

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
│   ├── (auth)/              sign-in page
│   ├── (dashboard)/         Today, Reports (weekly, calendar), Projects, Settings, Profile, Users
│   └── api/                 auth, avatars, backup (trigger, export), cron (reminders, backup), health probes, reports (export), sync (offline changes)
├── components/              UI, grouped by page; components/ui holds shadcn/ui, components/motion the animations and 3D logo
├── db/                      Drizzle schema and connection
├── instrumentation.ts       sets up the admin from .env when the server starts
└── lib/
    ├── actions/             Server Actions
    ├── queries/             reads used by pages
    ├── backup/              exporter, restore and the GitHub, S3 and GCS (incl. the server's bucket) providers
    ├── work-log-changes.ts  adding, editing and deleting entries, for Server Actions and /api/sync
    ├── outbox.ts, sync.ts   changes kept on the device until they sync, and what /api/sync accepts
    ├── crypto.ts            AES-256-GCM credential vault
    └── push.ts, alerts.ts   Web Push, Telegram and webhooks
.github/workflows/ci.yml     tests, then builds the image and pushes it to GHCR
docs/screenshots/            the screenshots in this README
drizzle/                     SQL migrations
public/                      manifest.json, sw.js, icons
scripts/                     cron loop, migrations for the production image, .env generator, icon generator
```
