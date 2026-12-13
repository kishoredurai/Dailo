"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useQuickEntry } from "@/components/quick-entry-provider";

/** Links from reminders and the home-screen shortcut end in #log to open quick entry. */
const LOG_HASH = "#log";

/** Registers public/sw.js and follows the links of tapped notifications. */
export function ServiceWorkerBridge() {
  const router = useRouter();
  const { openQuickEntry } = useQuickEntry();

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch((error: unknown) => console.error("Service worker registration failed", error));

    function onMessage(event: MessageEvent) {
      if (event.data?.type !== "navigate" || typeof event.data.url !== "string") return;
      const url = new URL(event.data.url, window.location.origin);
      if (url.origin !== window.location.origin) return;
      const path = url.pathname + url.search;
      if (path !== window.location.pathname + window.location.search) router.push(path);
      if (url.hash === LOG_HASH) openQuickEntry();
    }
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router, openQuickEntry]);

  useEffect(() => {
    if (window.location.hash !== LOG_HASH) return;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    openQuickEntry();
  }, [openQuickEntry]);

  return null;
}
