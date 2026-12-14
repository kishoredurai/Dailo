import type { Metadata } from "next";
import { Suspense } from "react";
import { CalendarView } from "@/components/calendar/calendar-view";
import { Skeleton } from "@/components/ui/skeleton";
import { monthGrid } from "@/lib/calendar";
import { parseMonthKey, startOfMonth, todayKey } from "@/lib/dates";
import { listLogsInRange } from "@/lib/queries/work-logs";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Monthly report" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Month({ searchParams }: { searchParams: SearchParams }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const today = todayKey(user.timezone);
  const currentMonthStart = startOfMonth(today);
  const monthStart = (typeof params.month === "string" && parseMonthKey(params.month)) || currentMonthStart;
  const { start, end } = monthGrid(monthStart);
  const entries = await listLogsInRange(user.id, start, end);

  return <CalendarView monthStart={monthStart} currentMonthStart={currentMonthStart} today={today} entries={entries} />;
}

function MonthSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-8 w-56" />
        </div>
        <Skeleton className="h-8 w-20" />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-[88px] rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-16 rounded-2xl" />
      <Skeleton className="h-[30rem] rounded-2xl" />
    </div>
  );
}

export default function CalendarPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<MonthSkeleton />}>
      <Month searchParams={searchParams} />
    </Suspense>
  );
}
