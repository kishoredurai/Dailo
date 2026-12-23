"use client";

import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { MonthGrid } from "@/components/calendar/month-grid";
import { CountUp } from "@/components/motion/count-up";
import { easeOutExpo } from "@/components/motion/fade-in";
import { PeriodSwitch } from "@/components/period-switch";
import { ReportDownload } from "@/components/report-download";
import { useQuickEntry } from "@/components/quick-entry-provider";
import { projectCountLabel, Stat, TimeDistribution } from "@/components/time-summary";
import { Button } from "@/components/ui/button";
import { useArrowNavigation } from "@/hooks/use-arrow-navigation";
import { buildCalendarMonth } from "@/lib/calendar";
import { addMonths, formatDateKey, monthDistanceLabel, startOfIsoWeek } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { isPlainClick } from "@/lib/events";
import { monthHref, weekHref } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { type DayLog, firstEditableDay } from "@/lib/work-logs";

type CalendarViewProps = {
  monthStart: string;
  currentMonthStart: string;
  today: string;
  /** Every entry on the month's grid, including the neighbouring days that fill its first and last weeks. */
  entries: DayLog[];
};

export function CalendarView({ monthStart, currentMonthStart, today, entries }: CalendarViewProps) {
  const router = useRouter();
  const { openQuickEntry } = useQuickEntry();
  const calendar = useMemo(() => buildCalendarMonth(monthStart, entries), [monthStart, entries]);
  const { month } = calendar;

  // The heading follows the month being navigated to before the server responds.
  const [targetMonth, setTargetMonth] = useState(monthStart);
  const [shownMonth, setShownMonth] = useState(monthStart);
  const [direction, setDirection] = useState(0);
  if (shownMonth !== monthStart) {
    setShownMonth(monthStart);
    setTargetMonth(monthStart);
    setDirection(monthStart > shownMonth ? 1 : -1);
  }
  const navigating = targetMonth !== monthStart;

  function navigate(nextMonth: string) {
    if (nextMonth === targetMonth) return;
    setTargetMonth(nextMonth);
    router.push(monthHref(nextMonth, currentMonthStart), { scroll: false });
  }

  function onLinkNavigate(event: React.MouseEvent<HTMLAnchorElement>, nextMonth: string) {
    if (isPlainClick(event)) setTargetMonth(nextMonth);
  }

  useArrowNavigation({
    previous: () => navigate(addMonths(targetMonth, -1)),
    next: () => navigate(addMonths(targetMonth, 1)),
    today: () => navigate(currentMonthStart),
  });

  const activeDays = month.dayTotals.filter(Boolean).length;
  const busiest = month.dayTotals.reduce((best, minutes, index) => (minutes > month.dayTotals[best] ? index : best), 0);
  const todayInMonth = today.startsWith(monthStart.slice(0, 7));
  const weekStart = startOfIsoWeek(todayInMonth ? today : monthStart);
  const monthName = formatDateKey(monthStart, { month: "long" });
  const logDate = todayInMonth ? today : firstEditableDay(monthStart, month.days[month.days.length - 1], today);

  return (
    <div className="flex flex-col gap-5">
      <PeriodSwitch active="month" weekHref={weekHref(weekStart, startOfIsoWeek(today))} monthHref={monthHref(monthStart, currentMonthStart)}>
        <ReportDownload today={today} weekStart={weekStart} monthStart={monthStart} initial="month" />
      </PeriodSwitch>
      <header className="flex animate-enter items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-sm text-muted-foreground">{monthDistanceLabel(targetMonth, currentMonthStart)}</p>
          <h1 className="text-2xl font-semibold tracking-tight">
            {formatDateKey(targetMonth, { month: "long", year: "numeric" })}
          </h1>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {targetMonth !== currentMonthStart && (
            <Button variant="outline" size="sm" asChild>
              <Link
                href="/calendar"
                scroll={false}
                onClick={(event) => onLinkNavigate(event, currentMonthStart)}
                title="This month (T)"
              >
                This month
              </Link>
            </Button>
          )}
          <MonthArrow
            monthStart={addMonths(targetMonth, -1)}
            currentMonthStart={currentMonthStart}
            label="Previous month"
            onNavigate={onLinkNavigate}
          >
            <ChevronLeftIcon />
          </MonthArrow>
          <MonthArrow
            monthStart={addMonths(targetMonth, 1)}
            currentMonthStart={currentMonthStart}
            label="Next month"
            onNavigate={onLinkNavigate}
          >
            <ChevronRightIcon />
          </MonthArrow>
        </div>
      </header>

      {/* CSS animations override Motion's inline styles, so the one-time entrance can't sit on the keyed content. */}
      <div className="animate-enter [--stagger:1]">
        <motion.div
          key={monthStart}
          initial={{ opacity: 0, x: direction * 24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.35, ease: easeOutExpo }}
          aria-busy={navigating}
          className={cn("flex flex-col gap-5 transition-opacity", navigating && "pointer-events-none opacity-50")}
        >
          {month.entryCount === 0 ? (
            <div className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-dashed px-4 py-3">
              <p className="text-sm text-muted-foreground">Nothing logged in {monthName}.</p>
              {logDate && (
                <Button size="sm" onClick={() => openQuickEntry({ date: logDate })}>
                  <PlusIcon />
                  Log work
                </Button>
              )}
            </div>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="Logged" value={<CountUp value={month.totalMinutes} format="duration" />} />
                <Stat
                  label="Per active day"
                  value={
                    activeDays ? <CountUp value={Math.round(month.totalMinutes / activeDays)} format="duration" /> : "–"
                  }
                  hint={`${activeDays} of ${month.days.length} days`}
                />
                <Stat
                  label="Busiest day"
                  value={
                    month.dayTotals[busiest]
                      ? formatDateKey(month.days[busiest], { weekday: "short", month: "short", day: "numeric" })
                      : "–"
                  }
                  hint={month.dayTotals[busiest] ? formatDuration(month.dayTotals[busiest]) : undefined}
                />
                <Stat label="Entries" value={<CountUp value={month.entryCount} />} hint={projectCountLabel(month)} />
              </dl>
              <TimeDistribution matrix={month} />
            </>
          )}

          <section aria-labelledby="calendar-days" className="flex flex-col gap-3">
            <h2 id="calendar-days" className="text-sm font-semibold">
              By day
            </h2>
            <MonthGrid calendar={calendar} entries={entries} today={today} />
          </section>
        </motion.div>
      </div>
    </div>
  );
}

type MonthArrowProps = {
  monthStart: string;
  currentMonthStart: string;
  label: string;
  onNavigate: (event: React.MouseEvent<HTMLAnchorElement>, monthStart: string) => void;
  children: React.ReactNode;
};

function MonthArrow({ monthStart, currentMonthStart, label, onNavigate, children }: MonthArrowProps) {
  return (
    <Button variant="outline" size="icon-sm" asChild>
      <Link
        href={monthHref(monthStart, currentMonthStart)}
        scroll={false}
        onClick={(event) => onNavigate(event, monthStart)}
        aria-label={label}
        title={`${label} (${label.startsWith("Previous") ? "←" : "→"})`}
      >
        {children}
      </Link>
    </Button>
  );
}
