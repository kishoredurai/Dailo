"use client";

import { CalendarRangeIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { easeOutExpo } from "@/components/motion/fade-in";
import { useQuickEntry } from "@/components/quick-entry-provider";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { WeeklyMatrix } from "@/components/weekly-matrix";
import { MarkdownExport } from "@/components/weekly/markdown-export";
import { useArrowNavigation } from "@/hooks/use-arrow-navigation";
import { addDays, formatDateKey, formatWeekRange, isoWeekKey, weekDistanceLabel } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { isPlainClick } from "@/lib/events";
import { weekHref } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { type WeeklyMatrix as Matrix, weeklyMarkdown } from "@/lib/weekly";
import type { DayLog } from "@/lib/work-logs";

const spring = { type: "spring", bounce: 0.15, duration: 0.6 } as const;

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

  const weekNumber = Number(isoWeekKey(targetWeek).slice(6));
  const activeDays = matrix.dayTotals.filter(Boolean).length;
  const busiest = matrix.dayTotals.reduce((best, minutes, index) => (minutes > matrix.dayTotals[best] ? index : best), 0);
  const quickEntryDate = today >= weekStart && today <= addDays(weekStart, 6) ? today : weekStart;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex animate-enter items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-sm text-muted-foreground">{weekDistanceLabel(targetWeek, currentWeekStart)}</p>
          <h1 className="text-2xl font-semibold tracking-tight">
            Week {weekNumber}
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
                <EmptyMedia variant="icon">
                  <CalendarRangeIcon />
                </EmptyMedia>
                <EmptyTitle>Nothing logged this week</EmptyTitle>
                <EmptyDescription>Entries you log for {formatWeekRange(weekStart)} roll up here by project and day.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button onClick={() => openQuickEntry({ date: quickEntryDate })}>
                  <PlusIcon />
                  Log work
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label="Logged" value={formatDuration(matrix.totalMinutes)} />
                <Stat
                  label="Per active day"
                  value={activeDays ? formatDuration(Math.round(matrix.totalMinutes / activeDays)) : "–"}
                  hint={`${activeDays} of 7 days`}
                />
                <Stat
                  label="Busiest day"
                  value={matrix.dayTotals[busiest] ? formatDateKey(matrix.days[busiest], { weekday: "long" }) : "–"}
                  hint={matrix.dayTotals[busiest] ? formatDuration(matrix.dayTotals[busiest]) : undefined}
                />
                <Stat label="Entries" value={String(matrix.entryCount)} hint={projectCountLabel(matrix)} />
              </dl>

              <Distribution matrix={matrix} />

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

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-lg font-semibold tabular-nums">{value}</dd>
      {hint && <dd className="truncate text-xs text-muted-foreground">{hint}</dd>}
    </div>
  );
}

function projectCountLabel(matrix: Matrix) {
  const count = matrix.rows.filter((row) => row.project).length;
  return count ? `across ${count} ${count === 1 ? "project" : "projects"}` : "general work only";
}

function Distribution({ matrix }: { matrix: Matrix }) {
  const rows = matrix.rows.filter((row) => row.totalMinutes > 0);
  if (rows.length === 0) return null;
  const share = (minutes: number) => Math.round((minutes / matrix.totalMinutes) * 100);

  return (
    <section aria-label="Share of time by project" className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-muted">
        {rows.map((row) => (
          <motion.div
            key={row.key}
            className="h-full"
            style={{ backgroundColor: row.project?.colorHex ?? "var(--muted-foreground)" }}
            initial={{ width: 0 }}
            animate={{ width: `${(row.totalMinutes / matrix.totalMinutes) * 100}%` }}
            transition={spring}
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center gap-1.5">
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: row.project?.colorHex ?? "var(--muted-foreground)" }}
            />
            <span className="font-medium">{row.project?.name ?? "General"}</span>
            <span className="text-muted-foreground tabular-nums">
              {formatDuration(row.totalMinutes)} · {share(row.totalMinutes)}%
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
