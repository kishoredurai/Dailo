"use client";

import { motion } from "motion/react";
import { formatDuration } from "@/lib/duration";
import type { TimeMatrix } from "@/lib/weekly";
import type { DayLogProject } from "@/lib/work-logs";

const spring = { type: "spring", bounce: 0.15, duration: 0.6 } as const;

export const projectColor = (project: DayLogProject | null) => project?.colorHex ?? "var(--muted-foreground)";

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="min-w-0 rounded-2xl surface p-4 ring-1 ring-foreground/10 hover-glow">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-lg font-semibold tabular-nums">{value}</dd>
      {hint && <dd className="truncate text-xs text-muted-foreground">{hint}</dd>}
    </div>
  );
}

export function projectCountLabel(matrix: TimeMatrix) {
  const count = matrix.rows.filter((row) => row.project).length;
  return count ? `across ${count} ${count === 1 ? "project" : "projects"}` : "general work only";
}

/** One bar split by each project's share of the logged time, with a legend. */
export function TimeDistribution({ matrix }: { matrix: TimeMatrix }) {
  const rows = matrix.rows.filter((row) => row.totalMinutes > 0);
  if (rows.length === 0) return null;
  const share = (minutes: number) => Math.round((minutes / matrix.totalMinutes) * 100);

  return (
    <section aria-label="Share of time by project" className="rounded-2xl surface p-4 ring-1 ring-foreground/10 hover-glow">
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-muted">
        {rows.map((row, index) => (
          <motion.div
            key={row.key}
            className="h-full"
            style={{ backgroundColor: projectColor(row.project) }}
            initial={{ width: 0 }}
            animate={{ width: `${(row.totalMinutes / matrix.totalMinutes) * 100}%` }}
            transition={{ ...spring, delay: 0.1 + index * 0.08 }}
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ backgroundColor: projectColor(row.project) }} />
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
