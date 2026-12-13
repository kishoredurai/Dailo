import type { Metadata } from "next";
import { Suspense } from "react";
import { FadeIn } from "@/components/motion/fade-in";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateKey, greetingFor, localTimeHHMM, todayKey } from "@/lib/dates";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Today" };

async function TodayHeader() {
  const user = await requireUser();
  const now = new Date();
  const today = todayKey(user.timezone, now);
  const firstName = user.name.split(" ")[0];

  return (
    <FadeIn className="flex flex-col gap-1">
      <p className="text-sm text-muted-foreground">
        {greetingFor(localTimeHHMM(user.timezone, now))}, {firstName}
      </p>
      <h1 className="text-2xl font-semibold tracking-tight">
        {formatDateKey(today, { weekday: "long", month: "long", day: "numeric" })}
      </h1>
    </FadeIn>
  );
}

export default function TodayPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-8 w-64" />
        </div>
      }
    >
      <TodayHeader />
    </Suspense>
  );
}
