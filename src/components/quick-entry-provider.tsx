"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { QuickEntryData } from "@/lib/queries/quick-entry";
import type { DayLog } from "@/lib/work-logs";

/** A change shown immediately while the server saves it: an entry added or replaced, or one removed. */
export type EntryChange = { type: "upsert"; entry: DayLog } | { type: "remove"; id: string };

type LogOptions = { text?: string; date?: string; projectId?: string | null };

/** What the composer opens with: new work to log, or an existing entry to edit. */
export type ComposerTarget =
  | { mode: "log"; text: string; date: string | null; projectId: string | null | undefined }
  | { mode: "edit"; entry: DayLog; content: string; durationMinutes: number };

type QuickEntryContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
  openQuickEntry: (options?: LogOptions) => void;
  /** Opens an entry for editing, optionally with unsaved text or time already in it. */
  openEntryEditor: (entry: DayLog, draft?: { content?: string; durationMinutes?: number }) => void;
  session: number;
  target: ComposerTarget;
  dataPromise: Promise<QuickEntryData>;
  /** The day the current page is showing; new entries default to it. */
  setViewedDate: (date: string | null) => void;
  /** Lets the visible day list show changes before the server confirms them. */
  registerOptimisticHandler: (handler: (changes: EntryChange[]) => void) => () => void;
  emitOptimistic: (changes: EntryChange[]) => void;
};

const QuickEntryContext = createContext<QuickEntryContextValue | null>(null);

/** The editor is the heaviest part of the composer, so it loads once the page is idle. */
function preloadEditor() {
  void import("@/components/entries/entry-editor");
}

export function QuickEntryProvider({
  dataPromise,
  children,
}: {
  dataPromise: Promise<QuickEntryData>;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const [target, setTarget] = useState<ComposerTarget>({ mode: "log", text: "", date: null, projectId: undefined });
  const viewedDateRef = useRef<string | null>(null);
  const optimisticHandlerRef = useRef<((changes: EntryChange[]) => void) | null>(null);
  const openRef = useRef(open);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    if (!("requestIdleCallback" in window)) {
      const timer = setTimeout(preloadEditor, 2_000);
      return () => clearTimeout(timer);
    }
    const handle = requestIdleCallback(preloadEditor, { timeout: 5_000 });
    return () => cancelIdleCallback(handle);
  }, []);

  const show = useCallback((next: ComposerTarget) => {
    setTarget(next);
    setSession((current) => current + 1);
    setOpen(true);
  }, []);

  const openQuickEntry = useCallback(
    (options: LogOptions = {}) =>
      show({
        mode: "log",
        text: options.text ?? "",
        date: options.date ?? viewedDateRef.current,
        projectId: options.projectId,
      }),
    [show],
  );

  const openEntryEditor = useCallback(
    (entry: DayLog, draft: { content?: string; durationMinutes?: number } = {}) =>
      show({
        mode: "edit",
        entry,
        content: draft.content ?? entry.content,
        durationMinutes: draft.durationMinutes ?? entry.durationMinutes,
      }),
    [show],
  );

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

  const setViewedDate = useCallback((date: string | null) => {
    viewedDateRef.current = date;
  }, []);

  const registerOptimisticHandler = useCallback((handler: (changes: EntryChange[]) => void) => {
    optimisticHandlerRef.current = handler;
    return () => {
      if (optimisticHandlerRef.current === handler) optimisticHandlerRef.current = null;
    };
  }, []);

  const emitOptimistic = useCallback((changes: EntryChange[]) => optimisticHandlerRef.current?.(changes), []);

  const value = useMemo<QuickEntryContextValue>(
    () => ({
      open,
      setOpen,
      openQuickEntry,
      openEntryEditor,
      session,
      target,
      dataPromise,
      setViewedDate,
      registerOptimisticHandler,
      emitOptimistic,
    }),
    [
      open,
      openQuickEntry,
      openEntryEditor,
      session,
      target,
      dataPromise,
      setViewedDate,
      registerOptimisticHandler,
      emitOptimistic,
    ],
  );

  return <QuickEntryContext value={value}>{children}</QuickEntryContext>;
}

export function useQuickEntry() {
  const context = use(QuickEntryContext);
  if (!context) throw new Error("useQuickEntry must be used inside QuickEntryProvider");
  return context;
}
