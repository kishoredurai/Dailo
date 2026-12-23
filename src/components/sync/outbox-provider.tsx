"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  startTransition,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";
import { todayKey } from "@/lib/dates";
import { randomId } from "@/lib/ids";
import {
  discard as discardChange,
  entryOf,
  entryState,
  followers,
  keepMine as keepMineChange,
  type NewChange,
  outboxKey,
  parseOutbox,
  type PendingChange,
  restore,
  sendable,
  settle,
  toQueuedChange,
  withoutLocalEntry,
} from "@/lib/outbox";
import type { QuickEntryData } from "@/lib/queries/quick-entry";
import type { ChangeOutcome } from "@/lib/sync";
import type { DayLog } from "@/lib/work-logs";

/** How long a save waits for the server before the change is kept on this device instead. */
const SAVE_TIMEOUT_MS = 15_000;
const SYNC_TIMEOUT_MS = 20_000;
/** Pauses before trying again after a sync didn't get through, longer after each failure. */
const RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000];
const SYNC_TOAST = "outbox-sync";

/** What became of a save sent straight to the server. When it went unanswered, it may still have arrived. */
export type SendResult<T> = { reached: true; result: T } | { reached: false; maybeSent: boolean };

export type SyncProblem = "signed-out" | "server";

/** "unreachable": the browser is online, but the last attempt to reach Dailo got no answer. */
export type Connection = "online" | "offline" | "unreachable";

export type Outbox = {
  /** Changes kept on this device, oldest first. */
  changes: PendingChange[];
  /** Today where the user lives, once known. */
  today: string | null;
  connection: Connection;
  syncing: boolean;
  problem: SyncProblem | null;
  isOffline: () => boolean;
  /** Whether a change should be kept on this device rather than sent now: offline, or behind changes still waiting to go. */
  shouldQueue: () => boolean;
  /** Keeps a change on this device until it can be sent; false if the browser wouldn't store it. */
  queue: (change: NewChange) => boolean;
  /** Saves straight to the server, telling a lost connection apart from the server's answer. */
  send: <T>(save: () => Promise<T>) => Promise<SendResult<T>>;
  /** Deletes an entry from this device: forgets it if it never left, or queues the delete. */
  deleteEntry: (entry: DayLog) => boolean;
  restoreEntry: (entry: DayLog) => boolean;
  /** Takes back a change, unless it may already have reached the server. */
  undo: (id: string) => void;
  /** Drops a change and the later ones to its entry. */
  discard: (id: string) => void;
  /** Settles a clash in favour of this device's version. */
  keepMine: (id: string) => void;
  syncNow: () => void;
  /** Deletes every change kept on this device, as when signing out. */
  clear: () => void;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  /** The clashing change being reviewed. */
  reviewing: string | null;
  review: (id: string | null) => void;
  /** Opens what needs sorting out for an entry: its clash, or otherwise the list of changes. */
  showIssue: (entryId: string) => void;
};

const OutboxContext = createContext<Outbox | null>(null);

class SaveTimeout extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new SaveTimeout()), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** fetch() rejects with a TypeError when it gets no response at all. */
const isNetworkError = (error: unknown) =>
  error instanceof TypeError ||
  error instanceof SaveTimeout ||
  (error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError"));

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

function readStored(userId: string): PendingChange[] {
  try {
    return parseOutbox(localStorage.getItem(outboxKey(userId)));
  } catch {
    return [];
  }
}

function writeStored(userId: string, changes: readonly PendingChange[]) {
  if (changes.length === 0) localStorage.removeItem(outboxKey(userId));
  else localStorage.setItem(outboxKey(userId), JSON.stringify(changes));
}

/** Runs `task` in one tab at a time, skipping it if another tab is already at it. */
async function inOneTab(name: string, task: () => Promise<void>) {
  // Web Locks only exist in secure contexts; elsewhere the server's change ids keep a double send harmless.
  if (!navigator.locks) return task();
  await navigator.locks.request(name, { ifAvailable: true }, async (lock) => {
    if (lock) await task();
  });
}

export function OutboxProvider({ dataPromise, children }: { dataPromise: Promise<QuickEntryData>; children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<{ id: string; timezone: string } | null>(null);
  const [changes, setChanges] = useState<PendingChange[]>([]);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const [unreachable, setUnreachable] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [problem, setProblem] = useState<SyncProblem | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [reviewing, setReviewing] = useState<string | null>(null);

  const userIdRef = useRef<string | null>(null);
  const changesRef = useRef<PendingChange[]>([]);
  const unreachableRef = useRef(false);
  const flushingRef = useRef(false);
  const failuresRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    dataPromise.then(
      (data) => {
        if (!cancelled) setUser({ id: data.userId, timezone: data.timezone });
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [dataPromise]);

  const markUnreachable = useCallback((value: boolean) => {
    unreachableRef.current = value;
    setUnreachable(value);
  }, []);

  /** Changes the stored queue, starting from what's stored now, which another tab may have changed. */
  const update = useCallback(
    (recipe: (current: PendingChange[]) => PendingChange[], { refresh = false } = {}) => {
      const userId = userIdRef.current;
      if (!userId) return false;
      const next = recipe(readStored(userId));
      try {
        writeStored(userId, next);
      } catch {
        return false;
      }
      changesRef.current = next;
      // A refresh that can't reach the server reloads the whole page, which offline means the browser's error page.
      if (!refresh || !navigator.onLine) setChanges(next);
      // Together with the refresh, so saved changes leave the queue as the server's data that includes them arrives.
      else
        startTransition(() => {
          setChanges(next);
          router.refresh();
        });
      return true;
    },
    [router],
  );

  const report = useCallback((outcomes: readonly ChangeOutcome[]) => {
    const saved = outcomes.filter((outcome) => outcome.status === "done").length;
    const troubled = outcomes.filter((outcome) => outcome.status === "failed" || outcome.status === "conflict").length;
    if (troubled > 0) {
      toast.warning(troubled === 1 ? "A change needs your attention" : `${troubled} changes need your attention`, {
        id: SYNC_TOAST,
        description: saved > 0 ? `${saved === 1 ? "1 other change was" : `${saved} other changes were`} saved.` : undefined,
        action: { label: "Review", onClick: () => setPanelOpen(true) },
      });
    } else if (saved > 0) {
      toast.success(saved === 1 ? "Synced 1 change" : `Synced ${saved} changes`, { id: SYNC_TOAST });
    }
  }, []);

  const flush = useCallback(
    async function flush() {
      const userId = userIdRef.current;
      if (!userId || flushingRef.current || !navigator.onLine) return;
      if (sendable(readStored(userId)).length === 0) return;
      flushingRef.current = true;
      setSyncing(true);
      clearTimeout(retryTimerRef.current);
      let more = false;
      try {
        await inOneTab(`dailo-outbox-${userId}`, async () => {
          const batch = sendable(readStored(userId));
          if (batch.length === 0) return;
          const ids = new Set(batch.map((change) => change.id));
          update((current) => current.map((change) => (ids.has(change.id) ? { ...change, sent: true } : change)));

          const response = await fetch("/api/sync", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ changes: batch.map(toQueuedChange) }),
            signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
          });
          markUnreachable(false);
          if (response.status === 401) {
            setProblem("signed-out");
            return;
          }
          if (response.status === 400 || response.status === 413) {
            const error = "This change couldn't be sent. Edit it to try again, or discard it.";
            update((current) =>
              current.map((change) => (ids.has(change.id) ? { ...change, status: "failed", error, sent: false } : change)),
            );
            return;
          }
          if (!response.ok) throw new Error(`Sync answered ${response.status}`);

          const { outcomes } = (await response.json()) as { outcomes: ChangeOutcome[] };
          update((current) => settle(current, outcomes), { refresh: true });
          failuresRef.current = 0;
          setProblem(null);
          report(outcomes);
          more = sendable(readStored(userId)).length > 0;
        });
      } catch (error) {
        if (isNetworkError(error)) markUnreachable(true);
        else setProblem("server");
        const delay = RETRY_DELAYS_MS[Math.min(failuresRef.current, RETRY_DELAYS_MS.length - 1)];
        failuresRef.current += 1;
        retryTimerRef.current = setTimeout(() => void flush(), delay);
      } finally {
        flushingRef.current = false;
        setSyncing(false);
      }
      if (more) void flush();
    },
    [update, report, markUnreachable],
  );

  useEffect(() => {
    if (!user) return;
    const userId = user.id;
    userIdRef.current = userId;
    changesRef.current = readStored(userId);
    setChanges(changesRef.current);

    function onStorage(event: StorageEvent) {
      if (event.key !== outboxKey(userId)) return;
      const next = parseOutbox(event.newValue);
      const left = new Set(next.map((change) => change.id));
      // Changes leaving the queue in another tab were most likely synced there, so the server has data this page hasn't seen.
      const synced = changesRef.current.some((change) => !left.has(change.id));
      changesRef.current = next;
      if (!synced || !navigator.onLine) setChanges(next);
      else
        startTransition(() => {
          setChanges(next);
          router.refresh();
        });
    }
    function onOnline() {
      failuresRef.current = 0;
      markUnreachable(false);
      void flush();
    }
    function onVisible() {
      if (document.visibilityState === "visible") void flush();
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    void flush();
    return () => {
      userIdRef.current = null;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      clearTimeout(retryTimerRef.current);
    };
  }, [user, router, flush, markUnreachable]);

  const hasSendable = sendable(changes).length > 0;

  const isOffline = useCallback(() => !navigator.onLine || unreachableRef.current, []);

  const shouldQueue = useCallback(() => {
    const userId = userIdRef.current;
    if (!userId) return false;
    return !navigator.onLine || sendable(readStored(userId)).length > 0;
  }, []);

  const queue = useCallback(
    (change: NewChange) => {
      const stored = update((current) => [...current, { ...change, status: "waiting" } as PendingChange]);
      if (stored) void flush();
      return stored;
    },
    [update, flush],
  );

  const send = useCallback(
    async <T,>(save: () => Promise<T>): Promise<SendResult<T>> => {
      try {
        const result = await withTimeout(save(), SAVE_TIMEOUT_MS);
        markUnreachable(false);
        return { reached: true, result };
      } catch (error) {
        // A rejected fetch never reached the server; anything else, like a timeout or an error page, may have.
        if (isNetworkError(error)) markUnreachable(true);
        return { reached: false, maybeSent: !(error instanceof TypeError) };
      }
    },
    [markUnreachable],
  );

  const deleteEntry = useCallback(
    (entry: DayLog) => {
      const stored = update(
        (current) =>
          withoutLocalEntry(current, entry.id) ?? [
            ...current,
            { id: randomId(), kind: "delete", entryId: entry.id, status: "waiting", base: entryState(entry) },
          ],
      );
      if (stored) void flush();
      return stored;
    },
    [update, flush],
  );

  const restoreEntry = useCallback(
    (entry: DayLog) => {
      const stored = update((current) => restore(current, entry, randomId()));
      if (stored) void flush();
      return stored;
    },
    [update, flush],
  );

  const undo = useCallback(
    (id: string) => {
      const userId = userIdRef.current;
      const change = userId ? readStored(userId).find((candidate) => candidate.id === id) : undefined;
      if (change && !change.sent && update((current) => discardChange(current, id))) return;
      toast.error("That change has already gone out. Edit or delete the entry instead.");
    },
    [update],
  );

  const discard = useCallback(
    (id: string) => {
      // One that went out unanswered may be saved anyway, which a refresh shows.
      const maybeSaved = followers(changesRef.current, id).some((change) => change.status === "waiting" && change.sent);
      update((current) => discardChange(current, id), { refresh: maybeSaved });
    },
    [update],
  );

  const keepMine = useCallback(
    (id: string) => {
      if (update((current) => keepMineChange(current, id))) void flush();
    },
    [update, flush],
  );

  const syncNow = useCallback(() => {
    failuresRef.current = 0;
    void flush();
  }, [flush]);

  const clear = useCallback(() => {
    update(() => []);
  }, [update]);

  const showIssue = useCallback((entryId: string) => {
    const issue = changesRef.current.find((change) => change.status !== "waiting" && entryOf(change) === entryId);
    if (issue?.status === "conflict") setReviewing(issue.id);
    else setPanelOpen(true);
  }, []);

  const today = useMemo(() => (user ? todayKey(user.timezone) : null), [user]);
  const connection: Connection = !online ? "offline" : unreachable && hasSendable ? "unreachable" : "online";

  const value = useMemo<Outbox>(
    () => ({
      changes,
      today,
      connection,
      syncing,
      problem,
      isOffline,
      shouldQueue,
      queue,
      send,
      deleteEntry,
      restoreEntry,
      undo,
      discard,
      keepMine,
      syncNow,
      clear,
      panelOpen,
      setPanelOpen,
      reviewing,
      review: setReviewing,
      showIssue,
    }),
    [
      changes,
      today,
      connection,
      syncing,
      problem,
      isOffline,
      shouldQueue,
      queue,
      send,
      deleteEntry,
      restoreEntry,
      undo,
      discard,
      keepMine,
      syncNow,
      clear,
      panelOpen,
      reviewing,
      showIssue,
    ],
  );

  return <OutboxContext value={value}>{children}</OutboxContext>;
}

export function useOutbox() {
  const context = use(OutboxContext);
  if (!context) throw new Error("useOutbox must be used inside OutboxProvider");
  return context;
}

/** Tells the user a change is kept on this device for now, with a way to take it back. */
export function toastKept(outbox: Outbox, title: string, onUndo: () => void) {
  toast(title, {
    description: outbox.isOffline() ? "It'll sync when you're back online." : "It'll sync in a moment.",
    action: { label: "Undo", onClick: onUndo },
  });
}
