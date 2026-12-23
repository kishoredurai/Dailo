"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { formatDateKey, startOfIsoWeek, weekDays } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { cn } from "@/lib/utils";

const spring = { type: "spring", bounce: 0.2, duration: 0.45 } as const;
/** Bars fill relative to a full working day, or the busiest day if that's longer. */
const FULL_DAY_MINUTES = 8 * 60;

type WeekStripProps = {
  selected: string;
  today: string;
  loggedByDay: ReadonlyMap<string, number>;
  hrefFor: (date: string) => string;
  onNavigate: (event: React.MouseEvent<HTMLAnchorElement>, date: string) => void;
};

export function WeekStrip({ selected, today, loggedByDay, hrefFor, onNavigate }: WeekStripProps) {
  const days = weekDays(startOfIsoWeek(selected));
  const scale = Math.max(FULL_DAY_MINUTES, ...days.map((day) => loggedByDay.get(day) ?? 0));

  return (
    <nav aria-label="Days this week" className="grid grid-cols-7 gap-1 rounded-2xl surface p-1.5 ring-1 ring-foreground/10 hover-glow">
      {days.map((day, index) => {
        const active = day === selected;
        const minutes = loggedByDay.get(day) ?? 0;
        const label = formatDateKey(day, { weekday: "long", month: "long", day: "numeric" });
        return (
          <Link
            key={day}
            href={hrefFor(day)}
            scroll={false}
            onClick={(event) => onNavigate(event, day)}
            aria-current={active ? "date" : undefined}
            aria-label={`${label}: ${minutes ? `${formatDuration(minutes)} logged` : "nothing logged"}`}
            className={cn(
              "relative isolate flex flex-col items-center gap-1 rounded-xl py-2 outline-none transition-[color,background-color,translate] duration-200 focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "text-primary-foreground"
                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground motion-safe:hover:-translate-y-0.5",
            )}
          >
            {active && (
              <motion.span
                layoutId="week-strip-pill"
                className="absolute inset-0 -z-10 rounded-xl bg-primary shadow-md shadow-primary/30"
                transition={spring}
              />
            )}
            <span className="text-[10px] font-medium tracking-wide uppercase">{formatDateKey(day, { weekday: "short" })}</span>
            <span className={cn("text-base leading-none font-semibold tabular-nums", day === today && !active && "text-primary")}>
              {Number(day.slice(8))}
            </span>
            <span className="h-1 w-6 overflow-hidden rounded-full bg-current/15">
              <motion.span
                className="block h-full rounded-full bg-current"
                initial={{ width: 0 }}
                animate={{ width: `${Math.round((minutes / scale) * 100)}%` }}
                transition={{ ...spring, delay: 0.15 + index * 0.05 }}
              />
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
