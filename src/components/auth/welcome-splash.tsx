"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Logo3D } from "@/components/motion/logo-3d";
import { postSignInPath } from "@/lib/redirects";

const HOLD_MS = 1350;
const EXIT_MS = 250;
/** The longest the 3D mark's turn can keep the screen up past HOLD_MS, should it stall. */
const FINALE_MAX_MS = 1400;

/** Starts the 3D mark's turn while the screen is still holding, and makes the screen wait for it to land. */
const FinaleContext = createContext<(turn: () => Promise<void>) => boolean>(() => false);

/** Holds the welcome screen while the destination prefetches, then fades the text out and continues. */
export function WelcomeSplash({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const holding = useRef(true);
  const turning = useRef<Promise<void>>(null);

  useEffect(() => {
    const next = postSignInPath(new URLSearchParams(window.location.search).get("next"));
    router.prefetch(next);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      router.replace(next);
      return;
    }
    let cancelled = false;
    let go = 0;
    const leave = () => {
      if (cancelled) return;
      setLeaving(true);
      go = window.setTimeout(() => router.replace(next), EXIT_MS);
    };
    const hold = window.setTimeout(() => {
      holding.current = false;
      if (!turning.current) return leave();
      Promise.race([turning.current, new Promise((resolve) => window.setTimeout(resolve, FINALE_MAX_MS))]).then(leave);
    }, HOLD_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(hold);
      window.clearTimeout(go);
    };
  }, [router]);

  const startFinale = useCallback((turn: () => Promise<void>) => {
    if (!holding.current) return false;
    turning.current = turn();
    return true;
  }, []);

  return (
    <FinaleContext value={startFinale}>
      <div data-leaving={leaving || undefined} className="group/splash flex flex-col items-center gap-8">
        {children}
      </div>
    </FinaleContext>
  );
}

const subscribeNoop = () => () => {};

export function WelcomeMark() {
  // Server HTML (a full page load, like returning from OAuth) draws the mark in. After an
  // in-app sign-in React creates it on the client, and it morphs over from the sign-in card instead.
  const fromServer = useSyncExternalStore(
    subscribeNoop,
    () => false,
    () => true,
  );
  const [intro] = useState(fromServer);
  const startFinale = use(FinaleContext);
  return <Logo3D className="size-24" intro={intro} ambient finale={startFinale} />;
}
