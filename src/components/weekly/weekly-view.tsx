"use client";

import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CountUp } from "@/components/motion/count-up";
import { ChartArt } from "@/components/motion/empty-art";
import { easeOutExpo } from "@/components/motion/fade-in";
import { useQuickEntry } from "@/components/quick-entry-provider";
import { Button } from "@/components/ui/button";
import { PeriodSwitch } from "@/components/period-switch";
import { ReportDownload } from "@/components/report-download";
import { projectCountLabel, Stat, TimeDistribution } from "@/components/time-summary";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { WeeklyMatrix } from "@/components/weekly-matrix";
import { MarkdownExport } from "@/components/weekly/markdown-export";
import { useArrowNavigation } from "@/hooks/use-arrow-navigation";
import {
  addDays,
  formatDateKey,
  formatWeekRange,
  isoWeekKey,
  monthWeek,
  monthWeekLabel,
  startOfMonth,
  weekDistanceLabel,
} from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { isPlainClick } from "@/lib/events";
import { monthHref, weekHref } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { type WeeklyMatrix as Matrix, weeklyMarkdown } from "@/lib/weekly";
import { type DayLog, firstEditableDay, READ_ONLY_ENTRIES } from "@/lib/work-logs";

type WeeklyViewProps = {
  weekStart: string;
  currentWeekStart: string;
  today: string;
  matrix: Matrix;
  entries: DayLog[];
};

export function WeeklyView({ weekStart, currentWeekStart, today, matrix, entries }: WeeklyViewProps) {
  const router = useRouter();
  const { openQuickEntry } = useQuickEntry();
  const markdown = useMemo(() => weeklyMarkdown(matrix, entries), [matrix, entries]);

  // The heading follows the week being navigated to before the server responds.
  const [targetWeek, setTargetWeek] = useState(weekStart);
  const [shownWeek, setShownWeek] = useState(weekStart);
  const [direction, setDirection] = useState(0);
  if (shownWeek !== weekStart) {
    setShownWeek(weekStart);
    setTargetWeek(weekStart);
    setDirection(weekStart > shownWeek ? 1 : -1);
  }
  const navigating = targetWeek !== weekStart;

  function navigate(nextWeek: string) {
    if (nextWeek === targetWeek) return;
    setTargetWeek(nextWeek);
    router.push(weekHref(nextWeek, currentWeekStart), { scroll: false });
  }

  function onLinkNavigate(event: React.MouseEvent<HTMLAnchorElement>, nextWeek: string) {
    if (isPlainClick(event)) setTargetWeek(nextWeek);
  }

  useArrowNavigation({
    previous: () => navigate(addDays(targetWeek, -7)),
    next: () => navigate(addDays(targetWeek, 7)),
    today: () => navigate(currentWeekStart),
  });

  const activeDays = matrix.dayTotals.filter(Boolean).length;
  const busiest = matrix.dayTotals.reduce((best, minutes, index) => (minutes > matrix.dayTotals[best] ? index : best), 0);
  const weekEnd = addDays(weekStart, 6);
  const logDate = today >= weekStart && today <= weekEnd ? today : firstEditableDay(weekStart, weekEnd, today);
  // The month the heading counts this week in.
  const { monthStart } = monthWeek(weekStart);

  return (
    <div className="flex flex-col gap-5">
      <PeriodSwitch
        active="week"
        weekHref={weekHref(weekStart, currentWeekStart)}
        monthHref={monthHref(monthStart, startOfMonth(today))}
      >
        <ReportDownload today={today} weekStart={weekStart} monthStart={monthStart} initial="week" />
      </PeriodSwitch>
      <header className="flex animate-enter items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-sm text-muted-foreground">{weekDistanceLabel(targetWeek, currentWeekStart)}</p>
          <h1 className="text-2xl font-semibold tracking-tight">
            {monthWeekLabel(targetWeek)}
            <span className="block text-base font-normal text-muted-foreground sm:inline sm:text-2xl">
              <span className="hidden sm:inline"> · </span>
              {formatWeekRange(targetWeek)}
            </span>
          </h1>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {targetWeek !== currentWeekStart && (
            <Button variant="outline" size="sm" asChild>
              <Link href="/weekly" scroll={false} onClick={(event) => onLinkNavigate(event, currentWeekStart)} title="This week (T)">
                This week
              </Link>
            </Button>
          )}
          <WeekArrow
            weekStart={addDays(targetWeek, -7)}
            currentWeekStart={currentWeekStart}
            label="Previous week"
            onNavigate={onLinkNavigate}
          >
            <ChevronLeftIcon />
          </WeekArrow>
          <WeekArrow
            weekStart={addDays(targetWeek, 7)}
            currentWeekStart={currentWeekStart}
            label="Next week"
            onNavigate={onLinkNavigate}
          >
            <ChevronRightIcon />
          </WeekArrow>
        </div>
      </header>

      {/* CSS animations override Motion's inline styles, so the one-time entrance can't sit on the keyed content. */}
      <div className="animate-enter [--stagger:1]">
        <motion.div
          key={weekStart}
          initial={{ opacity: 0, x: direction * 24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.35, ease: easeOutExpo }}
          aria-busy={navigating}
          className={cn("flex flex-col gap-5 transition-opacity", navigating && "pointer-events-none opacity-50")}
        >
          {matrix.entryCount === 0 ? (
            <Empty className="rounded-2xl border border-dashed py-14">
              <EmptyHeader>
                <EmptyMedia>
                  <ChartArt />
                </EmptyMedia>
                <EmptyTitle>Nothing logged this week</EmptyTitle>
                <EmptyDescription>
                  {logDate
                    ? `Entries you log for ${formatWeekRange(weekStart)} roll up here by project and day.`
                    : READ_ONLY_ENTRIES}
                </EmptyDescription>
              </EmptyHeader>
              {logDate && (
                <EmptyContent>
                  <Button onClick={() => openQuickEntry({ date: logDate })}>
                    <PlusIcon />
                    Log work
                  </Button>
                </EmptyContent>
              )}
            </Empty>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="Logged" value={<CountUp value={matrix.totalMinutes} format="duration" />} />
                <Stat
                  label="Per active day"
                  value={
                    activeDays ? <CountUp value={Math.round(matrix.totalMinutes / activeDays)} format="duration" /> : "–"
                  }
                  hint={`${activeDays} of 7 days`}
                />
                <Stat
                  label="Busiest day"
                  value={matrix.dayTotals[busiest] ? formatDateKey(matrix.days[busiest], { weekday: "long" }) : "–"}
                  hint={matrix.dayTotals[busiest] ? formatDuration(matrix.dayTotals[busiest]) : undefined}
                />
                <Stat label="Entries" value={<CountUp value={matrix.entryCount} />} hint={projectCountLabel(matrix)} />
              </dl>

              <TimeDistribution matrix={matrix} />

              <section aria-labelledby="weekly-breakdown" className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="weekly-breakdown" className="text-sm font-semibold">
                    By project and day
                  </h2>
                  <MarkdownExport markdown={markdown} filename={`dailo-${isoWeekKey(weekStart)}.md`} />
                </div>
                <WeeklyMatrix matrix={matrix} entries={entries} today={today} />
              </section>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}

type WeekArrowProps = {
  weekStart: string;
  currentWeekStart: string;
  label: string;
  onNavigate: (event: React.MouseEvent<HTMLAnchorElement>, weekStart: string) => void;
  children: React.ReactNode;
};

function WeekArrow({ weekStart, currentWeekStart, label, onNavigate, children }: WeekArrowProps) {
  return (
    <Button variant="outline" size="icon-sm" asChild>
      <Link
        href={weekHref(weekStart, currentWeekStart)}
        scroll={false}
        onClick={(event) => onNavigate(event, weekStart)}
        aria-label={label}
        title={`${label} (${label.startsWith("Previous") ? "←" : "→"})`}
      >
        {children}
      </Link>
    </Button>
  );
}
