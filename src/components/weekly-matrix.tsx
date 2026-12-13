"use client";

import { InboxIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { formatDateKey } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { dayHref } from "@/lib/routes";
import { cn } from "@/lib/utils";
import type { WeeklyMatrix as Matrix, WeeklyRow } from "@/lib/weekly";

const GENERAL_COLOR = "var(--muted-foreground)";
const spring = { type: "spring", bounce: 0.15, duration: 0.5 } as const;

const rowColor = (row: WeeklyRow) => row.project?.colorHex ?? GENERAL_COLOR;
const rowName = (row: WeeklyRow) => row.project?.name ?? "General";

/** Tint strength grows with the minutes in a cell, relative to the busiest cell of the week. */
const heat = (color: string, minutes: number, max: number) =>
  `color-mix(in oklab, ${color} ${Math.round(14 + (minutes / max) * 36)}%, transparent)`;

type WeeklyMatrixProps = { matrix: Matrix; today: string };

/** Project × day grid of logged time: a table on wide screens, one card per project on phones. */
export function WeeklyMatrix({ matrix, today }: WeeklyMatrixProps) {
  const maxCell = Math.max(1, ...matrix.rows.flatMap((row) => row.minutesByDay));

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
                    aria-label={`Open ${formatDateKey(day, { weekday: "long", month: "long", day: "numeric" })}`}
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
                  {row.plannedMinutes > 0 && (
                    <span className="mt-0.5 block pl-4.5 text-xs text-muted-foreground">
                      ~{formatDuration(row.plannedMinutes)} planned
                    </span>
                  )}
                </th>
                {row.minutesByDay.map((minutes, index) => (
                  <td key={matrix.days[index]} className={cn("px-1 py-1.5 text-right", matrix.days[index] === today && "bg-primary/5")}>
                    {minutes > 0 ? (
                      <motion.span
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={spring}
                        className="block rounded-md px-2 py-1.5 text-xs font-medium tabular-nums"
                        style={{ backgroundColor: heat(rowColor(row), minutes, maxCell) }}
                      >
                        {formatDuration(minutes)}
                      </motion.span>
                    ) : (
                      <span className="block px-2 py-1.5 text-xs text-muted-foreground/40">–</span>
                    )}
                  </td>
                ))}
                <td className="px-4 py-2 text-right font-semibold tabular-nums">{formatDuration(row.totalMinutes)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t bg-muted/40">
              <th scope="row" className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">
                Total
              </th>
              {matrix.dayTotals.map((minutes, index) => (
                <td key={matrix.days[index]} className="px-3 py-3 text-right text-xs font-medium tabular-nums">
                  {minutes ? formatDuration(minutes) : <span className="text-muted-foreground/40">–</span>}
                </td>
              ))}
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
              <span className="ml-auto font-semibold tabular-nums">{formatDuration(row.totalMinutes)}</span>
            </div>
            {row.plannedMinutes > 0 && (
              <p className="mt-0.5 text-xs text-muted-foreground">~{formatDuration(row.plannedMinutes)} planned</p>
            )}
            <div className="mt-3 grid grid-cols-7 gap-1.5">
              {row.minutesByDay.map((minutes, index) => {
                const day = matrix.days[index];
                return (
                  <Link
                    key={day}
                    href={dayHref(day, today)}
                    className="flex flex-col items-center gap-1"
                    aria-label={`${formatDateKey(day, { weekday: "long" })}: ${minutes ? formatDuration(minutes) : "nothing logged"}`}
                  >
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
                  </Link>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
