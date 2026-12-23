"use client";

import { ChevronLeftIcon, ChevronRightIcon, LockIcon, PlusIcon } from "lucide-react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useOptimistic, useRef, useState } from "react";
import { EntryCard, type ViewLog } from "@/components/daily/entry-card";
import { WeekStrip } from "@/components/daily/week-strip";
import { deleteEntry } from "@/components/entries/entry-actions";
import { CountUp } from "@/components/motion/count-up";
import { JournalArt } from "@/components/motion/empty-art";
import { easeOutExpo } from "@/components/motion/fade-in";
import { type EntryChange, useQuickEntry } from "@/components/quick-entry-provider";
import { useOutbox } from "@/components/sync/outbox-provider";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useArrowNavigation } from "@/hooks/use-arrow-navigation";
import { useMediaQuery } from "@/hooks/use-media-query";
import { addDays, formatDateKey, relativeDayLabel } from "@/lib/dates";
import { isPlainClick } from "@/lib/events";
import { entryState, withPending } from "@/lib/outbox";
import type { DayTotal } from "@/lib/queries/work-logs";
import { dayHref } from "@/lib/routes";
import { cn } from "@/lib/utils";
import {
  type DayLog,
  type DaySummary,
  isEditableDate,
  READ_ONLY_ENTRIES,
  sortDayLogs,
  summarizeLogs,
} from "@/lib/work-logs";

/** Applies changes to the day's list; an entry saved to another day leaves it. */
function applyChanges(logs: ViewLog[], { date, changes }: { date: string; changes: EntryChange[] }): ViewLog[] {
  return changes.reduce((current, change) => {
    if (change.type === "remove") return current.filter((log) => log.id !== change.id);
    const { entry } = change;
    if (entry.workDate !== date) return current.filter((log) => log.id !== entry.id);
    const next: ViewLog = { id: entry.id, ...entryState(entry), pending: true };
    return current.some((log) => log.id === entry.id)
      ? current.map((log) => (log.id === entry.id ? next : log))
      : [...current, next];
  }, logs);
}

type DayViewProps = {
  date: string;
  today: string;
  subtitle: string;
  logs: DayLog[];
  weekTotals: DayTotal[];
};

export function DayView({ date, today, subtitle, logs, weekTotals }: DayViewProps) {
  const router = useRouter();
  const { openQuickEntry, openEntryEditor, setViewedDay, registerOptimisticHandler } = useQuickEntry();
  const outbox = useOutbox();
  const swipeEnabled = useMediaQuery("(pointer: coarse)");
  const shownLogs = useMemo(() => withPending(logs, outbox.changes, date), [logs, outbox.changes, date]);
  const [optimisticLogs, applyOptimistic] = useOptimistic<ViewLog[], { date: string; changes: EntryChange[] }>(
    shownLogs,
    applyChanges,
  );

  // The strip and arrows follow the day being navigated to before the server responds.
  const [targetDate, setTargetDate] = useState(date);
  const [shownDate, setShownDate] = useState(date);
  const [direction, setDirection] = useState(0);
  if (shownDate !== date) {
    setShownDate(date);
    setTargetDate(date);
    setDirection(date > shownDate ? 1 : -1);
  }
  const navigating = targetDate !== date;

  const dateRef = useRef(date);
  useEffect(() => {
    dateRef.current = date;
    setViewedDay({ date, logs });
    return () => setViewedDay(null);
  }, [date, logs, setViewedDay]);

  const apply = (changes: EntryChange[]) => applyOptimistic({ date: dateRef.current, changes });

  useEffect(
    () => registerOptimisticHandler((changes) => applyOptimistic({ date: dateRef.current, changes })),
    [registerOptimisticHandler, applyOptimistic],
  );

  function navigate(nextDate: string) {
    if (nextDate === targetDate) return;
    setTargetDate(nextDate);
    router.push(dayHref(nextDate, today), { scroll: false });
  }

  function onLinkNavigate(event: React.MouseEvent<HTMLAnchorElement>, nextDate: string) {
    if (isPlainClick(event)) setTargetDate(nextDate);
  }

  useArrowNavigation({
    previous: () => navigate(addDays(targetDate, -1)),
    next: () => navigate(addDays(targetDate, 1)),
    today: () => navigate(today),
  });

  const summary = summarizeLogs(optimisticLogs);
  const entries = sortDayLogs(optimisticLogs);
  const loggedByDay = new Map(weekTotals.map((total) => [total.workDate, total.loggedMinutes]));
  loggedByDay.set(date, summary.loggedMinutes);
  const dayName = date === today ? "today" : relativeDayLabel(date, today);
  const editable = isEditableDate(date, today);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex animate-enter items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-sm text-muted-foreground">{subtitle}</p>
          <h1 className="truncate text-2xl font-semibold tracking-tight">
            {formatDateKey(date, {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: date.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
            })}
          </h1>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {targetDate !== today && (
            <Button variant="outline" size="sm" asChild>
              <Link href="/" scroll={false} onClick={(event) => onLinkNavigate(event, today)} title="Today (T)">
                Today
              </Link>
            </Button>
          )}
          <DayArrow date={addDays(targetDate, -1)} today={today} label="Previous day" onNavigate={onLinkNavigate}>
            <ChevronLeftIcon />
          </DayArrow>
          <DayArrow date={addDays(targetDate, 1)} today={today} label="Next day" onNavigate={onLinkNavigate}>
            <ChevronRightIcon />
          </DayArrow>
        </div>
      </header>

      <div className="animate-enter [--stagger:1]">
        <WeekStrip
          selected={targetDate}
          today={today}
          loggedByDay={loggedByDay}
          hrefFor={(day) => dayHref(day, today)}
          onNavigate={onLinkNavigate}
        />
      </div>

      {/* CSS animations override Motion's inline styles, so the one-time entrance can't sit on the keyed content. */}
      <div className="animate-enter [--stagger:2]">
        <motion.div
          key={date}
          initial={{ opacity: 0, x: direction * 24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.35, ease: easeOutExpo }}
          aria-busy={navigating}
          className={cn("flex flex-col gap-5 transition-opacity", navigating && "pointer-events-none opacity-50")}
        >
          {summary.entryCount === 0 ? (
            <Empty className="rounded-2xl border border-dashed py-14">
              <EmptyHeader>
                <EmptyMedia>
                  <JournalArt />
                </EmptyMedia>
                <EmptyTitle>
                  {date === today ? "Nothing logged yet today" : `Nothing logged for ${formatDateKey(date, { weekday: "long" })}`}
                </EmptyTitle>
                <EmptyDescription>
                  {editable ? (
                    <>
                      Write what you worked on as lines, bullets or numbered points. Tag it with{" "}
                      <code className="font-mono text-foreground">@project</code> and the hours, like{" "}
                      <code className="font-mono text-foreground">#1.5</code>, and mark lines with{" "}
                      <code className="font-mono text-foreground">#blocker</code> or{" "}
                      <code className="font-mono text-foreground">#note</code>.
                    </>
                  ) : (
                    READ_ONLY_ENTRIES
                  )}
                </EmptyDescription>
              </EmptyHeader>
              {editable && (
                <EmptyContent>
                  <Button onClick={() => openQuickEntry({ date })}>
                    <PlusIcon />
                    Log work
                  </Button>
                </EmptyContent>
              )}
            </Empty>
          ) : (
            <>
              <DaySummaryCard summary={summary} />

              <LayoutGroup>
                <ul className="relative flex flex-col gap-3">
                  <AnimatePresence initial={false} mode="popLayout">
                    {entries.map((entry) => (
                      <EntryCard
                        key={entry.id}
                        entry={entry}
                        swipeEnabled={swipeEnabled}
                        readOnly={!editable}
                        onEdit={() => openEntryEditor(entry)}
                        onAddMore={() => openQuickEntry({ date, projectId: entry.project?.id ?? null })}
                        onDelete={() => deleteEntry(entry, apply, outbox)}
                        onSyncIssue={() => outbox.showIssue(entry.id)}
                      />
                    ))}
                  </AnimatePresence>
                </ul>
              </LayoutGroup>

              {editable ? (
                <motion.div layout="position" className="flex flex-col items-center gap-3">
                  <button
                    type="button"
                    onClick={() => openQuickEntry({ date })}
                    className="group flex w-full items-center justify-center gap-2 rounded-xl border border-dashed py-3 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
                  >
                    <PlusIcon className="size-4 transition-transform duration-300 motion-safe:group-hover:rotate-90" />
                    Add to {dayName}
                  </button>
                  {swipeEnabled && (
                    <p className="text-xs text-muted-foreground">Swipe an entry left to delete it.</p>
                  )}
                </motion.div>
              ) : (
                <p className="flex items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-3 text-center text-sm text-muted-foreground">
                  <LockIcon className="size-3.5 shrink-0" aria-hidden />
                  {READ_ONLY_ENTRIES}
                </p>
              )}
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}

type DayArrowProps = {
  date: string;
  today: string;
  label: string;
  onNavigate: (event: React.MouseEvent<HTMLAnchorElement>, date: string) => void;
  children: React.ReactNode;
};

function DayArrow({ date, today, label, onNavigate, children }: DayArrowProps) {
  return (
    <Button variant="outline" size="icon-sm" asChild>
      <Link
        href={dayHref(date, today)}
        scroll={false}
        onClick={(event) => onNavigate(event, date)}
        aria-label={label}
        title={`${label} (${label.startsWith("Previous") ? "←" : "→"})`}
      >
        {children}
      </Link>
    </Button>
  );
}

function DaySummaryCard({ summary }: { summary: DaySummary }) {
  return (
    <section aria-label="Day summary" className="rounded-2xl surface p-4 ring-1 ring-foreground/10 hover-glow">
      <dl className="grid grid-cols-3 gap-3">
        <SummaryStat label="Logged" value={<CountUp value={summary.loggedMinutes} format="duration" />} />
        <SummaryStat label="Entries" value={<CountUp value={summary.entryCount} />} />
        <SummaryStat
          label="Blockers"
          value={<CountUp value={summary.blockerCount} />}
          className={summary.blockerCount > 0 ? "text-destructive" : "text-muted-foreground"}
        />
      </dl>
    </section>
  );
}

function SummaryStat({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("mt-0.5 truncate text-lg font-semibold tabular-nums", className)}>{value}</dd>
    </div>
  );
}
