import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { users, workLogs } from "@/db/schema";
import { REMINDER_WINDOW_MINUTES } from "@/lib/reminders";

export type ClaimedReminder = {
  id: string;
  name: string;
  encryptedAlertConfig: string | null;
  /** The user's calendar day the reminder is for. */
  localDate: string;
};

/**
 * Marks every user who is due a reminder at `now` as reminded and returns them. Due means:
 * reminders on, local time within the window after their reminder time, not reminded yet
 * today, and nothing but to-dos logged today. The reminded check is repeated against the
 * locked row, so overlapping cron runs can't claim the same user twice.
 */
export async function claimDueReminders(now: Date): Promise<ClaimedReminder[]> {
  const instant = now.toISOString();
  // CASE keeps Postgres from evaluating AT TIME ZONE for a zone it doesn't know.
  const rows = await db.execute<{ id: string; name: string; encrypted_alert_config: string | null; local_date: string }>(sql`
    with candidates as (
      select
        u.id,
        case when u.timezone in (select name from pg_timezone_names)
          then ${instant}::timestamptz at time zone u.timezone end as local_now,
        case when u.reminder_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          then u.reminder_time::time end as remind_at
      from ${users} u
      where u.reminder_enabled
    )
    update ${users} u
    set last_reminder_sent_at = ${instant}::timestamptz at time zone 'UTC'
    from candidates c
    where u.id = c.id
      and c.local_now::time >= c.remind_at
      and c.local_now::time - c.remind_at < make_interval(mins => ${REMINDER_WINDOW_MINUTES}::int)
      and case
        when c.local_now is null then false
        when u.last_reminder_sent_at is null then true
        else ((u.last_reminder_sent_at at time zone 'UTC') at time zone u.timezone)::date < c.local_now::date
      end
      and not exists (
        select 1 from ${workLogs} w
        where w.user_id = u.id and w.work_date = c.local_now::date and w.status <> 'TODO'
      )
    returning u.id, u.name, u.encrypted_alert_config, c.local_now::date::text as local_date
  `);

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    encryptedAlertConfig: row.encrypted_alert_config,
    localDate: row.local_date,
  }));
}
