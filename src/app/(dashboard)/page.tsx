import type { Metadata } from "next";
import { Suspense } from "react";
import { DayView } from "@/components/daily/day-view";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, dayDistanceLabel, greetingFor, isDateKey, localTimeHHMM, startOfIsoWeek, todayKey } from "@/lib/dates";
import { listDayLogs, listDayTotals } from "@/lib/queries/work-logs";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Today" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Day({ searchParams }: { searchParams: SearchParams }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const now = new Date();
  const today = todayKey(user.timezone, now);
  const date = typeof params.date === "string" && isDateKey(params.date) ? params.date : today;
  const weekStart = startOfIsoWeek(date);

  const [logs, weekTotals] = await Promise.all([
    listDayLogs(user.id, date),
    listDayTotals(user.id, weekStart, addDays(weekStart, 6)),
  ]);
  const subtitle =
    date === today
      ? `${greetingFor(localTimeHHMM(user.timezone, now))}, ${user.name.split(" ")[0]}`
      : dayDistanceLabel(date, today);

  return <DayView date={date} today={today} subtitle={subtitle} logs={logs} weekTotals={weekTotals} />;
}

function DaySkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-8 w-64" />
        </div>
        <Skeleton className="h-8 w-20" />
      </div>
      <Skeleton className="h-[74px] rounded-2xl" />
      <Skeleton className="h-[106px] rounded-2xl" />
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-14 rounded-xl" />
        <Skeleton className="h-14 rounded-xl" />
        <Skeleton className="h-14 rounded-xl" />
      </div>
    </div>
  );
}

export default function TodayPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<DaySkeleton />}>
      <Day searchParams={searchParams} />
    </Suspense>
  );
}
