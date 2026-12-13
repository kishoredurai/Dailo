"use client";

import { InboxIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { cellPeek, dayPeek, type Peek, PeekPopover, PeekSheet, rowPeek } from "@/components/weekly/logged-entries";
import { formatDateKey } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { dayHref } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { type WeeklyMatrix as Matrix, rowKey, type WeeklyRow } from "@/lib/weekly";
import type { DayLog } from "@/lib/work-logs";

const GENERAL_COLOR = "var(--muted-foreground)";
const spring = { type: "spring", bounce: 0.15, duration: 0.5 } as const;

const rowColor = (row: WeeklyRow) => row.project?.colorHex ?? GENERAL_COLOR;
const rowName = (row: WeeklyRow) => row.project?.name ?? "General";
const longDay = (day: string) => formatDateKey(day, { weekday: "long", month: "long", day: "numeric" });
const spoken = (minutes: number) => (minutes ? formatDuration(minutes) : "no time");

/** Tint strength grows with the minutes in a cell, relative to the busiest cell of the week. */
const heat = (color: string, minutes: number, max: number) =>
  `color-mix(in oklab, ${color} ${Math.round(14 + (minutes / max) * 36)}%, transparent)`;

/** Numbers that open their entries. */
const peekable =
  "cursor-pointer outline-none transition-[box-shadow,background-color] focus-visible:ring-2 focus-visible:ring-ring/50";

function groupEntries(entries: readonly DayLog[], keyOf: (entry: DayLog) => string) {
  const groups = new Map<string, DayLog[]>();
  for (const entry of entries) {
    const key = keyOf(entry);
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  return groups;
}

type WeeklyMatrixProps = { matrix: Matrix; entries: readonly DayLog[]; today: string };

/**
 * Project × day grid of logged time: a table on wide screens, one card per project on phones.
 * Clicking a number shows the entries behind it.
 */
export function WeeklyMatrix({ matrix, entries, today }: WeeklyMatrixProps) {
  const maxCell = Math.max(1, ...matrix.rows.flatMap((row) => row.minutesByDay));
  const groups = useMemo(
    () => ({
      byCell: groupEntries(entries, (entry) => `${rowKey(entry.project)}|${entry.workDate}`),
      byRow: groupEntries(entries, (entry) => rowKey(entry.project)),
      byDay: groupEntries(entries, (entry) => entry.workDate),
    }),
    [entries],
  );
  const cellEntries = (row: WeeklyRow, day: string) => groups.byCell.get(`${row.key}|${day}`) ?? [];
  const rowEntries = (row: WeeklyRow) => groups.byRow.get(row.key) ?? [];

  const [sheet, setSheet] = useState<Peek | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetOpener = useRef<HTMLElement | null>(null);

  function openSheet(peek: Peek, opener: HTMLElement) {
    sheetOpener.current = opener;
    setSheet(peek);
    setSheetOpen(true);
  }

  return (
    <>
      <div className="hidden overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10 md:block">
        <table className="w-full table-fixed text-sm">
          <colgroup>
            <col className="w-[26%]" />
            {matrix.days.map((day) => (
              <col key={day} />
            ))}
            <col className="w-[11%]" />
          </colgroup>
          <thead>
            <tr className="border-b">
              <th scope="col" className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">
                Project
              </th>
              {matrix.days.map((day) => (
                <th key={day} scope="col" className={cn("px-1 py-2 text-right font-normal", day === today && "bg-primary/5")}>
                  <Link
                    href={dayHref(day, today)}
                    className="inline-flex flex-col items-end rounded-md px-2 py-1 transition-colors hover:bg-muted"
                    aria-label={`Open ${longDay(day)}`}
                  >
                    <span className={cn("text-xs", day === today ? "font-medium text-primary" : "text-muted-foreground")}>
                      {formatDateKey(day, { weekday: "short" })}
                    </span>
                    <span className="font-semibold tabular-nums">{Number(day.slice(8))}</span>
                  </Link>
                </th>
              ))}
              <th scope="col" className="px-4 py-3 text-right text-xs font-medium text-muted-foreground">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row) => (
              <tr key={row.key} className="border-b last:border-0">
                <th scope="row" className="px-4 py-2 text-left font-normal">
                  <span className="flex items-center gap-2">
                    {row.project ? (
                      <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: rowColor(row) }} />
                    ) : (
                      <InboxIcon className="size-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span className="truncate font-medium">{rowName(row)}</span>
                  </span>
                </th>
                {row.minutesByDay.map((minutes, index) => {
                  const day = matrix.days[index];
                  const logged = cellEntries(row, day);
                  return (
                    <td key={day} className={cn("px-1 py-1.5 text-right", day === today && "bg-primary/5")}>
                      {logged.length > 0 ? (
                        <PeekPopover getPeek={() => cellPeek(row, day, logged)} today={today}>
                          <motion.button
                            type="button"
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={spring}
                            className={cn(
                              peekable,
                              "block w-full rounded-md px-2 py-1.5 text-right text-xs font-medium tabular-nums hover:ring-1 hover:ring-foreground/25 data-[state=open]:ring-2 data-[state=open]:ring-foreground/40",
                              !minutes && "text-muted-foreground hover:bg-muted",
                            )}
                            style={minutes ? { backgroundColor: heat(rowColor(row), minutes, maxCell) } : undefined}
                            aria-label={`${rowName(row)}, ${longDay(day)}: ${spoken(minutes)}. Show what was logged`}
                          >
                            {minutes ? formatDuration(minutes) : "0m"}
                          </motion.button>
                        </PeekPopover>
                      ) : (
                        <span className="block px-2 py-1.5 text-xs text-muted-foreground/40">–</span>
                      )}
                    </td>
                  );
                })}
                <td className="px-2 py-1.5 text-right">
                  <PeekPopover getPeek={() => rowPeek(row, matrix.weekStart, rowEntries(row))} today={today}>
                    <button
                      type="button"
                      className={cn(peekable, "rounded-md px-2 py-1 font-semibold tabular-nums hover:bg-muted data-[state=open]:bg-muted")}
                      aria-label={`${rowName(row)} this week: ${spoken(row.totalMinutes)}. Show what was logged`}
                    >
                      {formatDuration(row.totalMinutes)}
                    </button>
                  </PeekPopover>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t bg-muted/40">
              <th scope="row" className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">
                Total
              </th>
              {matrix.dayTotals.map((minutes, index) => {
                const day = matrix.days[index];
                const logged = groups.byDay.get(day);
                return (
                  <td key={day} className="px-1 py-2 text-right text-xs font-medium tabular-nums">
                    {logged ? (
                      <PeekPopover getPeek={() => dayPeek(day, logged)} today={today}>
                        <button
                          type="button"
                          className={cn(peekable, "rounded-md px-2 py-1 hover:bg-muted data-[state=open]:bg-muted")}
                          aria-label={`${longDay(day)}: ${spoken(minutes)} in total. Show what was logged`}
                        >
                          {formatDuration(minutes)}
                        </button>
                      </PeekPopover>
                    ) : (
                      <span className="px-2 text-muted-foreground/40">–</span>
                    )}
                  </td>
                );
              })}
              <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatDuration(matrix.totalMinutes)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <ul className="flex flex-col gap-2 md:hidden">
        {matrix.rows.map((row) => (
          <li key={row.key} className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
            <div className="flex items-center gap-2">
              {row.project ? (
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: rowColor(row) }} />
              ) : (
                <InboxIcon className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              <span className="truncate font-medium">{rowName(row)}</span>
              <button
                type="button"
                onClick={(event) => openSheet(rowPeek(row, matrix.weekStart, rowEntries(row)), event.currentTarget)}
                className={cn(peekable, "-mr-2 ml-auto rounded-md px-2 py-1 font-semibold tabular-nums active:bg-muted")}
                aria-label={`${rowName(row)} this week: ${spoken(row.totalMinutes)}. Show what was logged`}
              >
                {formatDuration(row.totalMinutes)}
              </button>
            </div>
            <div className="mt-3 grid grid-cols-7 gap-1.5">
              {row.minutesByDay.map((minutes, index) => {
                const day = matrix.days[index];
                const logged = cellEntries(row, day);
                const bar = (
                  <>
                    <span className="flex h-12 w-full items-end overflow-hidden rounded-md bg-muted/60">
                      <motion.span
                        className="block w-full rounded-md"
                        style={{ backgroundColor: rowColor(row) }}
                        initial={{ height: 0 }}
                        animate={{ height: `${(minutes / maxCell) * 100}%` }}
                        transition={spring}
                      />
                    </span>
                    <span className={cn("text-[10px]", day === today ? "font-medium text-primary" : "text-muted-foreground")}>
                      {formatDateKey(day, { weekday: "narrow" })}
                    </span>
                  </>
                );
                return logged.length > 0 ? (
                  <button
                    key={day}
                    type="button"
                    onClick={(event) => openSheet(cellPeek(row, day, logged), event.currentTarget)}
                    className={cn(peekable, "flex flex-col items-center gap-1 rounded-md active:opacity-70")}
                    aria-label={`${rowName(row)}, ${longDay(day)}: ${spoken(minutes)}. Show what was logged`}
                  >
                    {bar}
                  </button>
                ) : (
                  <Link
                    key={day}
                    href={dayHref(day, today)}
                    className="flex flex-col items-center gap-1"
                    aria-label={`${formatDateKey(day, { weekday: "long" })}: nothing logged. Open the day`}
                  >
                    {bar}
                  </Link>
                );
              })}
            </div>
          </li>
        ))}
      </ul>

      <PeekSheet peek={sheet} open={sheetOpen} onOpenChange={setSheetOpen} today={today} returnFocus={sheetOpener} />
    </>
  );
}
