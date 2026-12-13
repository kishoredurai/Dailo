"use client";

import { ChevronLeftIcon, ChevronRightIcon, ClipboardListIcon, InboxIcon, PlusIcon } from "lucide-react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useOptimistic, useRef, useState } from "react";
import { toast } from "sonner";
import { WeekStrip } from "@/components/daily/week-strip";
import { WorkLogEditDialog } from "@/components/daily/work-log-edit-dialog";
import { type ViewLog, WorkLogItem } from "@/components/daily/work-log-item";
import { easeOutExpo } from "@/components/motion/fade-in";
import { useQuickEntry } from "@/components/quick-entry-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { useMediaQuery } from "@/hooks/use-media-query";
import { createWorkLog, deleteWorkLog, setWorkLogStatus } from "@/lib/actions/work-logs";
import { addDays, formatDateKey, relativeDayLabel } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import type { DayTotal } from "@/lib/queries/work-logs";
import { cn } from "@/lib/utils";
import { type DayLog, type DaySummary, groupDayLogs, summarizeLogs, type TaskStatus, toggledStatus } from "@/lib/work-logs";

type Change =
  | { type: "add"; log: ViewLog }
  | { type: "status"; id: string; status: TaskStatus }
  | { type: "remove"; id: string };

function applyChange(logs: ViewLog[], change: Change): ViewLog[] {
  switch (change.type) {
    case "add":
      // Once the server list includes the entry, the optimistic copy must not duplicate it.
      return logs.some((log) => log.id === change.log.id) ? logs : [...logs, change.log];
    case "status":
      return logs.map((log) => (log.id === change.id ? { ...log, status: change.status } : log));
    case "remove":
      return logs.filter((log) => log.id !== change.id);
  }
}

export function dayHref(date: string, today: string) {
  return date === today ? "/" : `/?date=${date}`;
}

const isPlainClick = (event: React.MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

const IGNORE_SHORTCUTS_IN = "input, textarea, select, [contenteditable='true'], [role='dialog'], [role='menu'], [role='listbox']";

type DayViewProps = {
  date: string;
  today: string;
  subtitle: string;
  logs: DayLog[];
  weekTotals: DayTotal[];
};

export function DayView({ date, today, subtitle, logs, weekTotals }: DayViewProps) {
  const router = useRouter();
  const { openQuickEntry, setViewedDate, registerOptimisticHandler } = useQuickEntry();
  const swipeEnabled = useMediaQuery("(pointer: coarse)");
  const [optimisticLogs, applyOptimistic] = useOptimistic<ViewLog[], Change>(logs, applyChange);
  const [editing, setEditing] = useState<DayLog | null>(null);
  const [editOpen, setEditOpen] = useState(false);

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
    setViewedDate(date);
    return () => setViewedDate(null);
  }, [date, setViewedDate]);

  useEffect(
    () =>
      registerOptimisticHandler((log) => {
        if (log.workDate === dateRef.current) applyOptimistic({ type: "add", log: { ...log, pending: true } });
      }),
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

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest(IGNORE_SHORTCUTS_IN)) return;
      if (event.key === "ArrowLeft") navigate(addDays(targetDate, -1));
      else if (event.key === "ArrowRight") navigate(addDays(targetDate, 1));
      else if (event.key === "t") navigate(today);
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function changeStatus(log: ViewLog, status: TaskStatus) {
    if (log.status === status) return;
    startTransition(async () => {
      applyOptimistic({ type: "status", id: log.id, status });
      const result = await setWorkLogStatus(log.id, status).catch(() => null);
      if (!result?.ok) toast.error(result?.error ?? "Couldn't update that entry. Please try again.");
    });
  }

  function restore(log: ViewLog) {
    startTransition(async () => {
      if (log.workDate === dateRef.current) applyOptimistic({ type: "add", log: { ...log, pending: true } });
      const input = {
        title: log.title,
        notes: log.notes,
        projectId: log.project?.id ?? null,
        status: log.status,
        durationMinutes: log.durationMinutes,
        workDate: log.workDate,
      };
      const result = await createWorkLog(input, log.id).catch(() => null);
      if (!result?.ok) toast.error(result?.error ?? "Couldn't restore that entry.");
    });
  }

  function remove(log: ViewLog) {
    startTransition(async () => {
      applyOptimistic({ type: "remove", id: log.id });
      const result = await deleteWorkLog(log.id).catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? "Couldn't delete that entry. Please try again.");
        return;
      }
      toast(`Deleted “${log.title}”`, { action: { label: "Undo", onClick: () => restore(log) } });
    });
  }

  const summary = summarizeLogs(optimisticLogs);
  const groups = groupDayLogs(optimisticLogs);
  const loggedByDay = new Map(weekTotals.map((total) => [total.workDate, total.loggedMinutes]));
  loggedByDay.set(date, summary.loggedMinutes);
  const dayName = date === today ? "today" : relativeDayLabel(date, today);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-end justify-between gap-4">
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

      <WeekStrip
        selected={targetDate}
        today={today}
        loggedByDay={loggedByDay}
        hrefFor={(day) => dayHref(day, today)}
        onNavigate={onLinkNavigate}
      />

      <motion.div
        key={date}
        initial={{ opacity: 0, x: direction * 24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.35, ease: easeOutExpo }}
        aria-busy={navigating}
        className={cn("flex flex-col gap-5 transition-opacity", navigating && "pointer-events-none opacity-50")}
      >
        {summary.total === 0 ? (
          <Empty className="rounded-2xl border border-dashed py-14">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ClipboardListIcon />
              </EmptyMedia>
              <EmptyTitle>
                {date === today ? "Nothing logged yet today" : `Nothing logged for ${formatDateKey(date, { weekday: "long" })}`}
              </EmptyTitle>
              <EmptyDescription>
                Write what you worked on, tag it with <code className="font-mono text-foreground">@project</code> and{" "}
                <code className="font-mono text-foreground">#1h</code>, and press Enter.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={() => openQuickEntry({ date })}>
                <PlusIcon />
                Log work
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <>
            <DaySummaryCard summary={summary} />

            <LayoutGroup>
              <div className="relative flex flex-col gap-5">
                <AnimatePresence initial={false} mode="popLayout">
                  {groups.map((group) => (
                    <motion.section
                      key={group.key}
                      layout="position"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      aria-label={group.project?.name ?? "General"}
                    >
                      <header className="mb-2 flex items-center gap-2 px-1">
                        {group.project ? (
                          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: group.project.colorHex }} />
                        ) : (
                          <InboxIcon className="size-3.5 shrink-0 text-muted-foreground" />
                        )}
                        <h2 className="truncate text-sm font-semibold">{group.project?.name ?? "General"}</h2>
                        {group.project?.isArchived && (
                          <Badge variant="outline" className="text-[10px]">
                            Archived
                          </Badge>
                        )}
                        {group.loggedMinutes > 0 && (
                          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                            {formatDuration(group.loggedMinutes)}
                          </span>
                        )}
                      </header>
                      <ul className="relative flex flex-col gap-1.5">
                        <AnimatePresence initial={false} mode="popLayout">
                          {group.logs.map((log) => (
                            <WorkLogItem
                              key={log.id}
                              log={log}
                              swipeEnabled={swipeEnabled}
                              onToggle={() => changeStatus(log, toggledStatus(log.status))}
                              onStatusChange={(status) => changeStatus(log, status)}
                              onEdit={() => {
                                setEditing(log);
                                setEditOpen(true);
                              }}
                              onDelete={() => remove(log)}
                            />
                          ))}
                        </AnimatePresence>
                      </ul>
                    </motion.section>
                  ))}
                </AnimatePresence>
              </div>
            </LayoutGroup>

            <motion.div layout="position" className="flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={() => openQuickEntry({ date })}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed py-3 text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              >
                <PlusIcon className="size-4" />
                Add to {dayName}
              </button>
              {swipeEnabled && (
                <p className="text-xs text-muted-foreground">Swipe an entry right to complete it, left to delete it.</p>
              )}
            </motion.div>
          </>
        )}
      </motion.div>

      <WorkLogEditDialog open={editOpen} onOpenChange={setEditOpen} log={editing} today={today} />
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
  const progress = summary.total ? (summary.doneCount / summary.total) * 100 : 0;

  return (
    <section aria-label="Day summary" className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
      <dl className="grid grid-cols-3 gap-3">
        <SummaryStat label="Logged" value={formatDuration(summary.loggedMinutes)} />
        <SummaryStat label="Planned" value={summary.plannedMinutes ? formatDuration(summary.plannedMinutes) : "–"} />
        <SummaryStat label="Done" value={`${summary.doneCount} of ${summary.total}`} />
      </dl>
      <Progress value={progress} className="mt-4" aria-label="Entries done" />
    </section>
  );
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
