import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { WeeklyView } from "@/components/weekly/weekly-view";
import { addDays, parseIsoWeekKey, startOfIsoWeek, todayKey } from "@/lib/dates";
import { weeklyRollup } from "@/lib/queries/weekly";
import { listLogsInRange } from "@/lib/queries/work-logs";
import { requireUser } from "@/lib/session";
import { buildWeeklyMatrix, weeklyMarkdown } from "@/lib/weekly";

export const metadata: Metadata = { title: "Weekly" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Week({ searchParams }: { searchParams: SearchParams }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const today = todayKey(user.timezone);
  const currentWeekStart = startOfIsoWeek(today);
  const weekStart = (typeof params.week === "string" && parseIsoWeekKey(params.week)) || currentWeekStart;
  const weekEnd = addDays(weekStart, 6);

  const [cells, entries] = await Promise.all([
    weeklyRollup(user.id, weekStart, weekEnd),
    listLogsInRange(user.id, weekStart, weekEnd),
  ]);
  const matrix = buildWeeklyMatrix(weekStart, cells);

  return (
    <WeeklyView
      weekStart={weekStart}
      currentWeekStart={currentWeekStart}
      today={today}
      matrix={matrix}
      markdown={weeklyMarkdown(matrix, entries)}
    />
  );
}

function WeekSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-8 w-72" />
        </div>
        <Skeleton className="h-8 w-20" />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-[88px] rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-16 rounded-2xl" />
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}

export default function WeeklyPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<WeekSkeleton />}>
      <Week searchParams={searchParams} />
    </Suspense>
  );
}
