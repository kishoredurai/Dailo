"use client";

import { ChevronRightIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { projectColor } from "@/components/time-summary";
import { dayPeek, type Peek, PeekPopover, PeekSheet } from "@/components/weekly/logged-entries";
import type { CalendarMonth } from "@/lib/calendar";
import { formatDateKey, formatWeekRange, isoWeekKey, startOfIsoWeek } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { dayHref, weekHref } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { type DayLog, groupLogs } from "@/lib/work-logs";

const spring = { type: "spring", bounce: 0.15, duration: 0.5 } as const;
const WEEK_COLUMNS = "grid grid-cols-[repeat(7,minmax(0,1fr))_5.5rem]";

type Segment = { key: string; name: string; color: string; minutes: number };

type CalendarDay = {
  date: string;
  inMonth: boolean;
  minutes: number;
  /** Time per project, in the month's project order. */
  segments: Segment[];
  entries: DayLog[];
};

const longDay = (day: string) => formatDateKey(day, { weekday: "long", month: "long", day: "numeric" });
const weekNumber = (weekStart: string) => Number(isoWeekKey(weekStart).slice(6));

function dayLabel(day: CalendarDay) {
  if (day.entries.length === 0) return `${longDay(day.date)}: nothing logged. Open the day`;
  const split = day.segments.map((segment) => `${segment.name} ${formatDuration(segment.minutes)}`).join(", ");
  const total = day.minutes ? formatDuration(day.minutes) : "no time";
  return `${longDay(day.date)}: ${total}${split ? ` (${split})` : ""}. Show what was logged`;
}

type MonthGridProps = { calendar: CalendarMonth; entries: readonly DayLog[]; today: string };

/** A Monday-first month: each day shows its time split by project and opens the entries behind it. */
export function MonthGrid({ calendar, entries, today }: MonthGridProps) {
  const { grid, weeks, monthStart } = calendar;
  const days = useMemo(() => {
    const byDay = groupLogs(entries, (entry) => entry.workDate);
    return grid.days.map(
      (date, index): CalendarDay => ({
        date,
        inMonth: date.startsWith(monthStart.slice(0, 7)),
        minutes: grid.dayTotals[index],
        segments: grid.rows
          .filter((row) => row.minutesByDay[index] > 0)
          .map((row) => ({
            key: row.key,
            name: row.project?.name ?? "General",
            color: projectColor(row.project),
            minutes: row.minutesByDay[index],
          })),
        entries: byDay.get(date) ?? [],
      }),
    );
  }, [grid, entries, monthStart]);
  const rows = weeks.map((weekStart, index) => {
    const weekDays = days.slice(index * 7, index * 7 + 7);
    return { weekStart, days: weekDays, minutes: weekDays.reduce((total, day) => total + day.minutes, 0) };
  });
  const maxDay = Math.max(1, ...grid.dayTotals);
  const currentWeekStart = startOfIsoWeek(today);

  const [sheet, setSheet] = useState<Peek | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetOpener = useRef<HTMLElement | null>(null);

  function openSheet(day: CalendarDay, opener: HTMLElement) {
    sheetOpener.current = opener;
    setSheet(dayPeek(day.date, day.entries));
    setSheetOpen(true);
  }

  return (
    <>
      <div className="hidden overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10 md:block">
        <div aria-hidden className={cn(WEEK_COLUMNS, "border-b text-xs font-medium text-muted-foreground")}>
          {rows[0].days.map((day) => (
            <span key={day.date} className="px-3 py-2.5">
              {formatDateKey(day.date, { weekday: "short" })}
            </span>
          ))}
          <span className="px-3 py-2.5 text-right">Week</span>
        </div>
        {rows.map((row) => (
          <div key={row.weekStart} className={cn(WEEK_COLUMNS, "border-b last:border-0")}>
            {row.days.map((day) => (
              <div key={day.date} className={cn("flex min-h-24 border-r p-1", !day.inMonth && "bg-muted/40")}>
                <DesktopDay day={day} today={today} maxDay={maxDay} />
              </div>
            ))}
            <div className="flex p-1">
              <Link
                href={weekHref(row.weekStart, currentWeekStart)}
                className="flex flex-1 flex-col items-end justify-between rounded-lg p-2 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"
                aria-label={`Week ${weekNumber(row.weekStart)}, ${formatWeekRange(row.weekStart)}: ${row.minutes ? formatDuration(row.minutes) : "nothing logged"}. Open the week`}
              >
                <span className="text-xs text-muted-foreground">W{weekNumber(row.weekStart)}</span>
                {row.minutes ? (
                  <span className="font-semibold tabular-nums">{formatDuration(row.minutes)}</span>
                ) : (
                  <span className="text-muted-foreground/40">–</span>
                )}
              </Link>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 md:hidden">
        <div className="rounded-2xl bg-card p-2 ring-1 ring-foreground/10">
          <div aria-hidden className="grid grid-cols-7 gap-1 pb-1.5 text-center text-[11px] font-medium text-muted-foreground">
            {rows[0].days.map((day) => (
              <span key={day.date}>{formatDateKey(day.date, { weekday: "narrow" })}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {days.map((day) => (
              <MobileDay key={day.date} day={day} today={today} maxDay={maxDay} onOpen={openSheet} />
            ))}
          </div>
        </div>

        <ul aria-label="Weeks" className="divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10">
          {rows.map((row) => (
            <li key={row.weekStart}>
              <Link
                href={weekHref(row.weekStart, currentWeekStart)}
                className="flex items-center gap-2 px-4 py-3 text-sm transition-colors active:bg-muted"
              >
                <span className="shrink-0 font-medium">Week {weekNumber(row.weekStart)}</span>
                <span className="truncate text-xs text-muted-foreground">{formatWeekRange(row.weekStart)}</span>
                {row.minutes ? (
                  <span className="ml-auto shrink-0 font-semibold tabular-nums">{formatDuration(row.minutes)}</span>
                ) : (
                  <span className="ml-auto shrink-0 text-muted-foreground/40">–</span>
                )}
                <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <PeekSheet peek={sheet} open={sheetOpen} onOpenChange={setSheetOpen} today={today} returnFocus={sheetOpener} />
    </>
  );
}

function DesktopDay({ day, today, maxDay }: { day: CalendarDay; today: string; maxDay: number }) {
  const className =
    "flex flex-1 flex-col items-start gap-2 rounded-lg p-2 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50";
  const content = (
    <>
      <DayNumber day={day} today={today} />
      {day.entries.length > 0 && (
        <span className="mt-auto flex w-full flex-col gap-1.5">
          <span className="text-xs font-semibold tabular-nums">{day.minutes ? formatDuration(day.minutes) : "No time"}</span>
          <DayBar day={day} maxDay={maxDay} className="h-1.5" />
        </span>
      )}
    </>
  );

  return day.entries.length > 0 ? (
    <PeekPopover getPeek={() => dayPeek(day.date, day.entries)} today={today}>
      <button type="button" className={cn(className, "cursor-pointer data-[state=open]:bg-muted")} aria-label={dayLabel(day)}>
        {content}
      </button>
    </PeekPopover>
  ) : (
    <Link href={dayHref(day.date, today)} className={className} aria-label={dayLabel(day)}>
      {content}
    </Link>
  );
}

function MobileDay({
  day,
  today,
  maxDay,
  onOpen,
}: {
  day: CalendarDay;
  today: string;
  maxDay: number;
  onOpen: (day: CalendarDay, opener: HTMLElement) => void;
}) {
  const className = "flex h-16 min-w-0 flex-col items-center gap-1 rounded-lg px-0.5 py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring/50";
  const content = (
    <>
      <DayNumber day={day} today={today} compact />
      {day.entries.length > 0 && (
        <>
          <span className="mt-auto text-[10px] leading-none font-semibold tabular-nums">
            {day.minutes ? formatDuration(day.minutes) : "0m"}
          </span>
          <DayBar day={day} maxDay={maxDay} className="h-1" />
        </>
      )}
    </>
  );

  return day.entries.length > 0 ? (
    <button
      type="button"
      onClick={(event) => onOpen(day, event.currentTarget)}
      className={cn(className, "bg-muted/60 transition-colors active:bg-muted")}
      aria-label={dayLabel(day)}
    >
      {content}
    </button>
  ) : (
    <Link href={dayHref(day.date, today)} className={className} aria-label={dayLabel(day)}>
      {content}
    </Link>
  );
}

function DayNumber({ day, today, compact = false }: { day: CalendarDay; today: string; compact?: boolean }) {
  const firstOfMonth = day.date.endsWith("-01");
  return (
    <span
      className={cn(
        "grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-medium tabular-nums",
        day.date === today
          ? "bg-primary text-primary-foreground"
          : day.inMonth
            ? "text-foreground"
            : "text-muted-foreground/60",
      )}
    >
      {firstOfMonth && !compact ? formatDateKey(day.date, { month: "short", day: "numeric" }) : Number(day.date.slice(8))}
    </span>
  );
}

/** Length is relative to the busiest day shown; colors split it by project. */
function DayBar({ day, maxDay, className }: { day: CalendarDay; maxDay: number; className?: string }) {
  return (
    <span className={cn("flex w-full overflow-hidden rounded-full bg-foreground/[0.07]", className)}>
      <motion.span
        className="flex h-full gap-px overflow-hidden rounded-full"
        initial={{ width: 0 }}
        animate={{ width: `${(day.minutes / maxDay) * 100}%` }}
        transition={spring}
      >
        {day.segments.map((segment) => (
          <span key={segment.key} className="h-full" style={{ flexGrow: segment.minutes, backgroundColor: segment.color }} />
        ))}
      </motion.span>
    </span>
  );
}
