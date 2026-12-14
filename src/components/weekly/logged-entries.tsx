"use client";

import { ArrowRightIcon, InboxIcon, LockIcon, PencilIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { entryProjectName } from "@/components/entries/entry-actions";
import { EntryContent } from "@/components/entries/entry-content";
import { useQuickEntry } from "@/components/quick-entry-provider";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDateKey, formatWeekRange, relativeDayLabel } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { dayHref } from "@/lib/routes";
import { cn } from "@/lib/utils";
import type { WeeklyRow } from "@/lib/weekly";
import { type DayLog, type DayLogProject, isEditableDate, READ_ONLY_ENTRIES, sortDayLogs } from "@/lib/work-logs";

/** The entries behind one number on the weekly page. */
export type Peek = {
  title: string;
  subtitle: string;
  minutes: number;
  /** Shown beside the title: a project's color, the General icon for null, nothing for a whole day. */
  project?: DayLogProject | null;
  entries: DayLog[];
  /** What tells the listed entries apart, or null when they share a project and a day. */
  label: "day" | "project" | null;
  /** The day every entry is on, for the link to it. */
  day: string | null;
};

const longDay = (day: string) => formatDateKey(day, { weekday: "long", month: "long", day: "numeric" });
const countLabel = (count: number) => `${count} ${count === 1 ? "entry" : "entries"}`;
const totalMinutes = (entries: readonly DayLog[]) => entries.reduce((total, entry) => total + entry.durationMinutes, 0);
const focusMovedOn = () => document.activeElement !== null && document.activeElement !== document.body;

export function cellPeek(row: WeeklyRow, day: string, entries: DayLog[]): Peek {
  return {
    title: row.project?.name ?? "General",
    subtitle: longDay(day),
    minutes: totalMinutes(entries),
    project: row.project,
    entries,
    label: null,
    day,
  };
}

export function rowPeek(row: WeeklyRow, weekStart: string, entries: DayLog[]): Peek {
  return {
    title: row.project?.name ?? "General",
    subtitle: `${formatWeekRange(weekStart)} · ${countLabel(entries.length)}`,
    minutes: row.totalMinutes,
    project: row.project,
    entries,
    label: "day",
    day: null,
  };
}

export function dayPeek(day: string, entries: DayLog[]): Peek {
  return {
    title: longDay(day),
    subtitle: countLabel(entries.length),
    minutes: totalMinutes(entries),
    entries: sortDayLogs(entries),
    label: "project",
    day,
  };
}

/** Wraps a number in the desktop table so clicking it shows what was logged. */
export function PeekPopover({
  getPeek,
  today,
  children,
}: {
  getPeek: () => Peek;
  today: string;
  children: React.ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        aria-labelledby={titleId}
        className="w-96 max-w-[calc(100vw-2rem)] gap-0 p-0"
        onCloseAutoFocus={(event) => {
          // Edit hands focus to the composer; pulling it back to the trigger would fight the composer's focus trap.
          if (focusMovedOn()) event.preventDefault();
        }}
      >
        <PeekPanel getPeek={getPeek} today={today} titleId={titleId} onDone={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

function PeekPanel({
  getPeek,
  today,
  titleId,
  onDone,
}: {
  getPeek: () => Peek;
  today: string;
  titleId: string;
  onDone: () => void;
}) {
  const peek = getPeek();
  return (
    <>
      <PeekHeader peek={peek} titleId={titleId} className="p-3" />
      <LoggedEntries peek={peek} today={today} onDone={onDone} inset="px-3" />
    </>
  );
}

/** The phone layout's version: one bottom sheet the matrix opens for whichever number was tapped. */
export function PeekSheet({
  peek,
  open,
  onOpenChange,
  today,
  returnFocus,
}: {
  peek: Peek | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: string;
  /** The sheet has no trigger of its own, so closing hands focus back to whatever opened it. */
  returnFocus: React.RefObject<HTMLElement | null>;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        className="pb-[env(safe-area-inset-bottom)]"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (!focusMovedOn()) returnFocus.current?.focus();
        }}
      >
        {peek && (
          <>
            <DrawerHeader>
              <PeekHeader peek={peek} Title={DrawerTitle} Description={DrawerDescription} />
            </DrawerHeader>
            <LoggedEntries peek={peek} today={today} onDone={() => onOpenChange(false)} inset="px-4" />
          </>
        )}
      </DrawerContent>
    </Drawer>
  );
}

function PeekHeader({
  peek,
  titleId,
  className,
  Title = "p",
  Description = "p",
}: {
  peek: Peek;
  titleId?: string;
  className?: string;
  Title?: React.ElementType;
  Description?: React.ElementType;
}) {
  return (
    <div className={cn("flex items-start gap-2.5 text-left", className)}>
      {peek.project !== undefined && <ProjectMark project={peek.project} className="mt-1.5" />}
      <div className="min-w-0 flex-1">
        <Title id={titleId} className="truncate text-sm font-semibold">
          {peek.title}
        </Title>
        <Description className="text-xs text-muted-foreground">{peek.subtitle}</Description>
      </div>
      <span className="text-sm font-semibold tabular-nums">{peek.minutes ? formatDuration(peek.minutes) : "No time"}</span>
    </div>
  );
}

function ProjectMark({ project, className }: { project: DayLogProject | null; className?: string }) {
  return project ? (
    <span className={cn("size-2.5 shrink-0 rounded-full", className)} style={{ backgroundColor: project.colorHex }} />
  ) : (
    <InboxIcon className={cn("size-3.5 shrink-0 text-muted-foreground", className)} />
  );
}

function LoggedEntries({
  peek,
  today,
  onDone,
  inset,
}: {
  peek: Peek;
  today: string;
  onDone: () => void;
  /** Horizontal padding, so dividers can still run edge to edge. */
  inset: string;
}) {
  const { openEntryEditor } = useQuickEntry();
  const single = peek.label === null && peek.entries.length === 1 ? peek.entries[0] : null;
  const canEdit = (entry: DayLog) => isEditableDate(entry.workDate, today);

  function edit(entry: DayLog) {
    onDone();
    openEntryEditor(entry);
  }

  return (
    <>
      <ul className={cn("flex max-h-[min(55vh,28rem)] flex-col overflow-y-auto border-t", inset)}>
        {peek.entries.map((entry) => (
          <li key={entry.id} className="flex flex-col gap-1.5 border-b py-3 last:border-b-0">
            {!single && (
              <div className="flex min-w-0 items-center gap-2 text-xs">
                {peek.label === "project" && (
                  <>
                    <ProjectMark project={entry.project} />
                    <span className="truncate font-medium">{entryProjectName(entry)}</span>
                  </>
                )}
                {peek.label === "day" && (
                  <Link
                    href={dayHref(entry.workDate, today)}
                    onClick={onDone}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {relativeDayLabel(entry.workDate, today)}
                  </Link>
                )}
                <span className="ml-auto shrink-0 text-muted-foreground tabular-nums">
                  {entry.durationMinutes ? formatDuration(entry.durationMinutes) : "No time"}
                </span>
                {canEdit(entry) ? (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => edit(entry)}
                    aria-label={`Edit the ${entryProjectName(entry)} entry for ${longDay(entry.workDate)}`}
                  >
                    <PencilIcon />
                  </Button>
                ) : (
                  <span title={READ_ONLY_ENTRIES} className="flex size-6 items-center justify-center text-muted-foreground">
                    <LockIcon className="size-3" aria-hidden />
                    <span className="sr-only">Read-only</span>
                  </span>
                )}
              </div>
            )}
            <EntryContent content={entry.content} className="text-sm" />
          </li>
        ))}
      </ul>
      {(single || peek.day) && (
        <div className={cn("flex items-center gap-2 border-t py-2", inset)}>
          {single &&
            (canEdit(single) ? (
              <Button variant="ghost" size="sm" onClick={() => edit(single)} className="-ml-1.5">
                <PencilIcon />
                Edit
              </Button>
            ) : (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <LockIcon className="size-3" aria-hidden />
                Read-only
              </span>
            ))}
          {peek.day && (
            <Button variant="ghost" size="sm" asChild className="-mr-1.5 ml-auto">
              <Link href={dayHref(peek.day, today)} onClick={onDone} aria-label={`Open ${longDay(peek.day)}`}>
                Open day
                <ArrowRightIcon />
              </Link>
            </Button>
          )}
        </div>
      )}
    </>
  );
}
