ALTER TABLE "users" ADD COLUMN "encrypted_alert_config" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_reminder_sent_at" timestamp;