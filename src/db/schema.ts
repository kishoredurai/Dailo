import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export const workCategoryEnum = pgEnum("work_category", ["PROJECT", "GENERAL"]);
export const backupProviderEnum = pgEnum("backup_provider", ["NONE", "GITHUB", "S3", "GCS", "SERVER"]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  timezone: text("timezone").default("Asia/Kolkata").notNull(),

  // Better Auth admin plugin. The ADMIN_EMAIL account is the only admin; a banned account is disabled.
  role: text("role").default("user").notNull(),
  banned: boolean("banned").default(false).notNull(),
  banReason: text("ban_reason"),
  banExpires: timestamp("ban_expires"),

  // Reminder Settings
  reminderEnabled: boolean("reminder_enabled").default(true).notNull(),
  reminderTime: text("reminder_time").default("20:30").notNull(), // 24h format (e.g., 8:30 PM)
  // Optional Telegram chat id and webhook URL, encrypted like the backup config.
  encryptedAlertConfig: text("encrypted_alert_config"),
  // At most one reminder per local day; the cron claims a user by setting this.
  lastReminderSentAt: timestamp("last_reminder_sent_at"),

  // Backup Settings (Sensitive fields stored encrypted via AES-256-GCM)
  activeBackupProvider: backupProviderEnum("active_backup_provider").default("NONE").notNull(),
  encryptedBackupConfig: text("encrypted_backup_config"),
  lastBackupAt: timestamp("last_backup_at"),
  // Why the most recent backup failed; cleared by the next success.
  lastBackupError: text("last_backup_error"),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

// Photos uploaded on the Profile page, served by /api/avatars/:userId, which users.image then points to.
// Kept out of users so Better Auth's session lookups never load the bytes.
export const userAvatars = pgTable("user_avatars", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  contentType: text("content_type").notNull(),
  data: bytea("data").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Better Auth tables. Everyone signs in with Google, the SSO provider or GitHub, so accounts.password stays empty.
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    // Required by the admin plugin's schema; impersonation itself is turned off.
    impersonatedBy: text("impersonated_by"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("accounts_user_id_idx").on(table.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)],
);

// Instance-wide settings that admins change on /admin. Always a single row.
export const appSettings = pgTable(
  "app_settings",
  {
    id: boolean("id").default(true).primaryKey(),
    signupEnabled: boolean("signup_enabled").default(true).notNull(),
    githubSignInEnabled: boolean("github_sign_in_enabled").default(false).notNull(),
    oidcSignInEnabled: boolean("oidc_sign_in_enabled").default(false).notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [check("app_settings_single_row", sql`${table.id}`)],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    name: text("name").notNull(),
    colorHex: text("color_hex").default("#3b82f6").notNull(),
    isArchived: boolean("is_archived").default(false).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    // @project mentions in quick entry resolve by name, so names must be unique per user.
    uniqueIndex("projects_user_name_unique").on(table.userId, sql`lower(${table.name})`),
  ],
);

export const workLogs = pgTable(
  "work_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    category: workCategoryEnum("category").notNull(),
    // Markdown: paragraphs, lists, bold and italic, with #blocker / #note marking lines.
    content: text("content").notNull(),
    durationMinutes: integer("duration_minutes").default(0).notNull(),
    // The calendar day in the user's timezone, as 'YYYY-MM-DD'.
    workDate: date("work_date", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    // One entry per project per day; general work (no project) counts as one project.
    unique("work_logs_user_day_project_key").on(table.userId, table.workDate, table.projectId).nullsNotDistinct(),
    index("work_logs_project_id_idx").on(table.projectId),
  ],
);

/**
 * Changes to entries that a browser sent under its own id. A browser that lost the
 * connection before hearing back sends the change again, and finding it here stops
 * it from being applied twice. Rows are pruned after a month.
 */
export const appliedChanges = pgTable(
  "applied_changes",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("applied_changes_user_id_created_at_idx").on(table.userId, table.createdAt)],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    deviceLabel: text("device_label"), // e.g., "Pixel / iPhone Safari PWA"
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("push_subscriptions_user_id_idx").on(table.userId)],
);

export const usersRelations = relations(users, ({ many }) => ({
  projects: many(projects),
  workLogs: many(workLogs),
  pushSubscriptions: many(pushSubscriptions),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  user: one(users, { fields: [projects.userId], references: [users.id] }),
  workLogs: many(workLogs),
}));

export const workLogsRelations = relations(workLogs, ({ one }) => ({
  user: one(users, { fields: [workLogs.userId], references: [users.id] }),
  project: one(projects, { fields: [workLogs.projectId], references: [projects.id] }),
}));

export const pushSubscriptionsRelations = relations(pushSubscriptions, ({ one }) => ({
  user: one(users, { fields: [pushSubscriptions.userId], references: [users.id] }),
}));

export type User = typeof users.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type WorkLog = typeof workLogs.$inferSelect;
export type NewWorkLog = typeof workLogs.$inferInsert;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type WorkCategory = (typeof workCategoryEnum.enumValues)[number];
export type BackupProvider = (typeof backupProviderEnum.enumValues)[number];
