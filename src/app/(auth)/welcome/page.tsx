import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense, ViewTransition } from "react";
import { WelcomeMark, WelcomeSplash } from "@/components/auth/welcome-splash";
import { LOGO_TRANSITION_NAME } from "@/components/logo";
import { SplitText } from "@/components/motion/split-text";
import { DEFAULT_TIMEZONE, formatDateKey, todayKey } from "@/lib/dates";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Welcome" };

const NEW_ACCOUNT_MS = 10 * 60 * 1000;

async function Greeting() {
  const session = await getSession();
  if (!session) redirect("/login");

  const { name, createdAt, timezone } = session.user;
  const now = new Date();
  const firstName = name.trim().split(/\s+/)[0];
  const isNew = now.getTime() - new Date(createdAt).getTime() < NEW_ACCOUNT_MS;
  const today = formatDateKey(todayKey(timezone ?? DEFAULT_TIMEZONE, now), {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <h1 className="text-3xl font-semibold tracking-tight text-balance">
        <SplitText text={`${isNew ? "Welcome" : "Welcome back"}, ${firstName}`} delay={0.2} />
      </h1>
      <p className="animate-enter text-sm text-muted-foreground [--stagger:5]">
        {isNew ? "Your workspace is ready." : today}
      </p>
    </div>
  );
}

export default function WelcomePage() {
  return (
    <WelcomeSplash>
      <ViewTransition name={LOGO_TRANSITION_NAME} share="logo-morph" default="none">
        <WelcomeMark />
      </ViewTransition>
      <div className="flex flex-col items-center gap-6 transition duration-300 group-data-leaving/splash:-translate-y-1 group-data-leaving/splash:opacity-0">
        <Suspense fallback={<div className="h-[4.25rem]" />}>
          <Greeting />
        </Suspense>
        <div
          role="progressbar"
          aria-label="Opening your workspace"
          className="h-1 w-40 overflow-hidden rounded-full bg-foreground/10"
        >
          <div className="h-full origin-left rounded-full bg-linear-to-r from-logo-blue via-logo-cyan to-logo-teal motion-safe:animate-progress" />
        </div>
      </div>
    </WelcomeSplash>
  );
}
