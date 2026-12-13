ALTER TABLE "work_logs" ADD COLUMN "content" text;--> statement-breakpoint
-- The title becomes the first paragraph of the entry and the notes follow it.
UPDATE "work_logs" SET "content" = "title" || coalesce(E'\n\n' || nullif(btrim("notes"), ''), '');--> statement-breakpoint
-- One entry per project per day: same-day entries for a project fold into the earliest one,
-- keeping every body (oldest first) and their summed time, capped at 24 hours.
UPDATE "work_logs" AS "keeper"
SET "content" = "merged"."content", "duration_minutes" = "merged"."minutes"
FROM (
  SELECT
    (array_agg("id" ORDER BY "created_at", "id"))[1] AS "keep_id",
    string_agg("content", E'\n\n' ORDER BY "created_at", "id") AS "content",
    least(sum("duration_minutes"), 1440)::integer AS "minutes"
  FROM "work_logs"
  GROUP BY "user_id", "work_date", "project_id"
  HAVING count(*) > 1
) AS "merged"
WHERE "keeper"."id" = "merged"."keep_id";--> statement-breakpoint
DELETE FROM "work_logs" AS "entry"
USING (
  SELECT "id", row_number() OVER (PARTITION BY "user_id", "work_date", "project_id" ORDER BY "created_at", "id") AS "position"
  FROM "work_logs"
) AS "ranked"
WHERE "entry"."id" = "ranked"."id" AND "ranked"."position" > 1;
