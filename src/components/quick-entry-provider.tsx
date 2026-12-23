"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { QuickEntryData } from "@/lib/queries/quick-entry";
import type { DayLog, DayLogProject } from "@/lib/work-logs";

/** A change shown immediately while the server saves it: an entry added or replaced, or one removed. */
export type EntryChange = { type: "upsert"; entry: DayLog } | { type: "remove"; id: string };

/**
 * `project` is shown even when it isn't an active project. `replaces` is a change kept on
 * this device that the server turned down, which goes once this one is saved.
 */
type LogOptions = {
  text?: string;
  date?: string;
  projectId?: string | null;
  project?: DayLogProject | null;
  durationMinutes?: number;
  replaces?: string;
};

type EditDraft = {
  content?: string;
  durationMinutes?: number;
  workDate?: string;
  project?: DayLogProject | null;
  replaces?: string;
};

/** What the composer opens with: new work to log, or an existing entry to edit. */
export type ComposerTarget =
  | {
      mode: "log";
      text: string;
      date: string | null;
      projectId: string | null | undefined;
      project?: DayLogProject | null;
      durationMinutes?: number;
      replaces?: string;
    }
  | {
      mode: "edit";
      entry: DayLog;
      content: string;
      durationMinutes: number;
      workDate?: string;
      project?: DayLogProject | null;
      replaces?: string;
    };

/** The day the current page is showing, with its saved entries. */
type ViewedDay = { date: string; logs: DayLog[] };

type QuickEntryContextValue = {
  open: boolean;
  setOpen: (open: boolean) => void;
  openQuickEntry: (options?: LogOptions) => void;
  /** Opens an entry for editing, optionally with unsaved changes already in it. */
  openEntryEditor: (entry: DayLog, draft?: EditDraft) => void;
  session: number;
  target: ComposerTarget;
  dataPromise: Promise<QuickEntryData>;
  /** New entries default to the viewed day, and offline the composer falls back on its entries. */
  setViewedDay: (day: ViewedDay | null) => void;
  viewedDay: () => ViewedDay | null;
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
  const viewedDayRef = useRef<ViewedDay | null>(null);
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
    ({ text = "", date, projectId, ...options }: LogOptions = {}) =>
      show({ mode: "log", text, date: date ?? viewedDayRef.current?.date ?? null, projectId, ...options }),
    [show],
  );

  const openEntryEditor = useCallback(
    (entry: DayLog, { content, durationMinutes, ...draft }: EditDraft = {}) =>
      show({
        mode: "edit",
        entry,
        content: content ?? entry.content,
        durationMinutes: durationMinutes ?? entry.durationMinutes,
        ...draft,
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

  const setViewedDay = useCallback((day: ViewedDay | null) => {
    viewedDayRef.current = day;
  }, []);

  const viewedDay = useCallback(() => viewedDayRef.current, []);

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
      setViewedDay,
      viewedDay,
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
      setViewedDay,
      viewedDay,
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
