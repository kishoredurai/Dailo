"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { LogoMark } from "@/components/logo";
import { postSignInPath } from "@/lib/redirects";

const HOLD_MS = 1350;
const EXIT_MS = 250;

/** Holds the welcome screen while the destination prefetches, then fades the text out and continues. */
export function WelcomeSplash({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const next = postSignInPath(new URLSearchParams(window.location.search).get("next"));
    router.prefetch(next);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      router.replace(next);
      return;
    }
    const leave = window.setTimeout(() => setLeaving(true), HOLD_MS);
    const go = window.setTimeout(() => router.replace(next), HOLD_MS + EXIT_MS);
    return () => {
      window.clearTimeout(leave);
      window.clearTimeout(go);
    };
  }, [router]);

  return (
    <div data-leaving={leaving || undefined} className="group/splash flex flex-col items-center gap-8">
      {children}
    </div>
  );
}

const subscribeNoop = () => () => {};

export function WelcomeMark() {
  // Server HTML (a full page load, like returning from OAuth) pops the mark in. After an
  // in-app sign-in React creates it on the client, and it morphs over from the sign-in card instead.
  const fromServer = useSyncExternalStore(
    subscribeNoop,
    () => false,
    () => true,
  );
  const [intro] = useState(fromServer);
  return <LogoMark className="size-20 rounded-3xl" intro={intro} ambient />;
}
