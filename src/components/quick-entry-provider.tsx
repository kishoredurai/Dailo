"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { QuickEntryData } from "@/lib/queries/quick-entry";
import type { QuickEntryProject } from "@/lib/quick-entry";
import type { TaskStatus } from "@/lib/work-logs";

/** A just-submitted entry, shown immediately while the server saves it. */
export type OptimisticLog = {
  id: string;
  title: string;
  notes: string | null;
  project: QuickEntryProject | null;
  status: TaskStatus;
  durationMinutes: number;
  workDate: string;
};

type OpenOptions = { text?: string; date?: string };

type QuickEntryContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
  openQuickEntry: (options?: OpenOptions) => void;
  session: number;
  initialText: string;
  initialDate: string | null;
  dataPromise: Promise<QuickEntryData>;
  /** The day the current page is showing; new entries default to it. */
  setViewedDate: (date: string | null) => void;
  /** Lets the visible day list render new entries before the server confirms them. */
  registerOptimisticHandler: (handler: (log: OptimisticLog) => void) => () => void;
  emitOptimistic: (log: OptimisticLog) => void;
};

const QuickEntryContext = createContext<QuickEntryContextValue | null>(null);

export function QuickEntryProvider({
  dataPromise,
  children,
}: {
  dataPromise: Promise<QuickEntryData>;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const [initialText, setInitialText] = useState("");
  const [initialDate, setInitialDate] = useState<string | null>(null);
  const viewedDateRef = useRef<string | null>(null);
  const optimisticHandlerRef = useRef<((log: OptimisticLog) => void) | null>(null);
  const openRef = useRef(open);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const openQuickEntry = useCallback((options: OpenOptions = {}) => {
    setInitialText(options.text ?? "");
    setInitialDate(options.date ?? viewedDateRef.current);
    setSession((current) => current + 1);
    setOpen(true);
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      if (openRef.current) setOpen(false);
      else openQuickEntry();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openQuickEntry]);

  const value = useMemo<QuickEntryContextValue>(
    () => ({
      open,
      setOpen,
      openQuickEntry,
      session,
      initialText,
      initialDate,
      dataPromise,
      setViewedDate: (date) => {
        viewedDateRef.current = date;
      },
      registerOptimisticHandler: (handler) => {
        optimisticHandlerRef.current = handler;
        return () => {
          if (optimisticHandlerRef.current === handler) optimisticHandlerRef.current = null;
        };
      },
      emitOptimistic: (log) => optimisticHandlerRef.current?.(log),
    }),
    [open, openQuickEntry, session, initialText, initialDate, dataPromise],
  );

  return <QuickEntryContext value={value}>{children}</QuickEntryContext>;
}

export function useQuickEntry() {
  const context = use(QuickEntryContext);
  if (!context) throw new Error("useQuickEntry must be used inside QuickEntryProvider");
  return context;
}
