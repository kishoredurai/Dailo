DROP INDEX "work_logs_user_date_idx";--> statement-breakpoint
ALTER TABLE "work_logs" ALTER COLUMN "content" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "work_logs" DROP COLUMN "title";--> statement-breakpoint
ALTER TABLE "work_logs" DROP COLUMN "notes";--> statement-breakpoint
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_user_day_project_key" UNIQUE NULLS NOT DISTINCT("user_id","work_date","project_id");