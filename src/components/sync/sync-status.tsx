"use client";

import {
  CloudAlertIcon,
  CloudCheckIcon,
  CloudOffIcon,
  CloudUploadIcon,
  type LucideIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { useQuickEntry } from "@/components/quick-entry-provider";
import { dayLabel, describeChange, ProjectMark } from "@/components/sync/change-label";
import { type Outbox, useOutbox } from "@/components/sync/outbox-provider";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { followers, heldChanges, type PendingChange, retryDraft } from "@/lib/outbox";
import { cn } from "@/lib/utils";

type Tone = "quiet" | "busy" | "attention" | "error" | "done";

const TONES: Record<Tone, string> = {
  quiet: "border-border bg-muted/60 text-muted-foreground hover:bg-muted",
  busy: "border-primary/25 bg-primary/10 text-primary hover:bg-primary/15",
  attention: "border-amber-500/30 bg-amber-500/10 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300",
  error: "border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/15",
  done: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300",
};

type Status = { tone: Tone; icon: LucideIcon; label: string; title: string; detail: string };

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** Where syncing stands, most pressing first: in the header in a few words, and in the panel at more length. */
function statusOf({ connection, syncing, problem }: Outbox, waiting: number, issues: number): Status {
  const attention = count(issues, "needs attention", "need attention");
  if (problem === "signed-out") {
    return {
      tone: "error",
      icon: CloudAlertIcon,
      label: "Sign in to sync",
      title: "You've been signed out",
      detail: "Your changes are kept on this device. Sign in again to sync them.",
    };
  }
  if (issues > 0 && connection === "online" && !syncing && waiting === 0) {
    return {
      tone: "attention",
      icon: TriangleAlertIcon,
      label: attention,
      title: issues === 1 ? "A change wasn't saved" : `${issues} changes weren't saved`,
      detail: "Nothing has been overwritten. Choose what to do with each below.",
    };
  }
  const label = (text: string) => (issues > 0 ? attention : text);
  if (connection === "offline") {
    return {
      tone: issues > 0 ? "attention" : "quiet",
      icon: CloudOffIcon,
      label: label(waiting > 0 ? `Offline · ${waiting} waiting` : "Offline"),
      title: "You're offline",
      detail: "Changes you make are saved on this device and sync on their own once you're back online.",
    };
  }
  if (connection === "unreachable" || problem === "server") {
    return {
      tone: issues > 0 ? "attention" : "quiet",
      icon: CloudOffIcon,
      label: label(`${waiting} waiting`),
      title: connection === "unreachable" ? "Can't reach Dailo" : "Dailo isn't responding",
      detail: "Your changes are saved on this device. Dailo keeps trying to sync them.",
    };
  }
  if (syncing || waiting > 0) {
    return {
      tone: issues > 0 ? "attention" : "busy",
      icon: CloudUploadIcon,
      label: label(syncing ? "Syncing…" : `${waiting} waiting`),
      title: syncing ? "Syncing…" : "Waiting to sync",
      detail: `${count(waiting, "change is", "changes are")} on ${waiting === 1 ? "its" : "their"} way.`,
    };
  }
  return {
    tone: "done",
    icon: CloudCheckIcon,
    label: "Synced",
    title: "Everything's synced",
    detail: "All your changes are saved.",
  };
}

/** Shows in the header while changes wait on this device, or when there's no connection. */
export function SyncStatus() {
  const outbox = useOutbox();
  const { changes, connection, panelOpen, setPanelOpen } = outbox;
  const held = heldChanges(changes);
  const issues = changes.filter((change) => change.status !== "waiting");
  const waiting = changes.filter((change) => change.status === "waiting" && !held.has(change.id));
  const status = statusOf(outbox, waiting.length, issues.length);
  // Kept while the panel is open, so it can show that everything got through.
  const visible = connection !== "online" || changes.length > 0 || panelOpen;

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          key="sync-status"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.9 }}
          transition={{ duration: 0.2 }}
        >
          <Popover open={panelOpen} onOpenChange={setPanelOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  TONES[status.tone],
                )}
              >
                <status.icon className={cn("size-3.5", outbox.syncing && "motion-safe:animate-pulse")} aria-hidden />
                {status.label}
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 max-w-[calc(100vw-1rem)] gap-0 p-0">
              <SyncPanel status={status} issues={issues} waiting={waiting} />
            </PopoverContent>
          </Popover>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

type SyncPanelProps = { status: Status; issues: PendingChange[]; waiting: PendingChange[] };

function SyncPanel({ status, issues, waiting }: SyncPanelProps) {
  const outbox = useOutbox();
  const { changes, today, connection, syncing, problem, setPanelOpen } = outbox;
  const { openQuickEntry, openEntryEditor } = useQuickEntry();
  const [discarding, setDiscarding] = useState<string | null>(null);
  const canRetry = connection !== "offline" && problem !== "signed-out" && !syncing && waiting.length > 0;

  function edit(change: PendingChange) {
    const draft = retryDraft(changes, change.id);
    if (!draft) return;
    setPanelOpen(false);
    const { state } = draft;
    if (draft.kind === "add") {
      openQuickEntry({
        text: state.content,
        date: state.workDate,
        projectId: state.project?.id ?? null,
        project: state.project,
        durationMinutes: state.durationMinutes || undefined,
        replaces: change.id,
      });
    } else {
      openEntryEditor(draft.entry, {
        content: state.content,
        durationMinutes: state.durationMinutes,
        workDate: state.workDate,
        project: state.project,
        replaces: change.id,
      });
    }
  }

  return (
    <div className="flex max-h-[min(32rem,var(--radix-popover-content-available-height))] flex-col">
      <header className="flex items-start gap-3 p-3">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-full border", TONES[status.tone])}>
          <status.icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{status.title}</p>
          <p className="text-xs text-muted-foreground">{status.detail}</p>
          {problem === "signed-out" ? (
            <Button asChild size="xs" className="mt-2">
              <Link href="/login">Sign in</Link>
            </Button>
          ) : (
            canRetry && (
              <Button size="xs" variant="outline" className="mt-2" onClick={outbox.syncNow}>
                <RefreshCwIcon />
                Try now
              </Button>
            )
          )}
        </div>
      </header>

      <div className="overflow-y-auto">
        {issues.length > 0 && (
          <section className="border-t p-2">
            <h3 className="px-1 pb-1.5 text-xs font-medium text-muted-foreground">Needs your attention</h3>
            <ul className="flex flex-col gap-1.5">
              {issues.map((change) => {
                const { title, date, project, excerpt } = describeChange(change);
                const later = followers(changes, change.id).length - 1;
                const conflict = change.status === "conflict";
                const editable = !conflict && retryDraft(changes, change.id) !== null;
                return (
                  <li key={change.id} className="rounded-lg border p-2.5">
                    <p className="flex items-center gap-1.5">
                      <ProjectMark project={project} />
                      <span className="truncate font-medium">{title}</span>
                      <span className="ml-auto shrink-0 text-xs text-muted-foreground">{dayLabel(date, today)}</span>
                    </p>
                    {excerpt && <p className="mt-0.5 truncate text-xs text-muted-foreground">{excerpt}</p>}
                    <p className={cn("mt-1 text-xs", conflict ? "text-amber-700 dark:text-amber-300" : "text-destructive")}>
                      {conflict
                        ? change.current
                          ? "Changed on another device first."
                          : "Deleted on another device first."
                        : (change.error ?? "This change couldn't be saved.")}
                      {later > 0 && ` ${count(later, "later change waits", "later changes wait")} on it.`}
                    </p>
                    <div className="mt-2 flex items-center justify-end gap-1.5">
                      {discarding === change.id ? (
                        <>
                          <span className="mr-auto text-xs text-muted-foreground">
                            Discard {later > 0 ? "these changes" : "this change"}?
                          </span>
                          <Button size="xs" variant="ghost" onClick={() => setDiscarding(null)}>
                            Cancel
                          </Button>
                          <Button
                            size="xs"
                            variant="destructive"
                            onClick={() => {
                              setDiscarding(null);
                              outbox.discard(change.id);
                            }}
                          >
                            Discard
                          </Button>
                        </>
                      ) : conflict ? (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            setPanelOpen(false);
                            outbox.review(change.id);
                          }}
                        >
                          Review
                        </Button>
                      ) : (
                        <>
                          <Button size="xs" variant="ghost" onClick={() => setDiscarding(change.id)}>
                            Discard
                          </Button>
                          {editable && (
                            <Button size="xs" variant="outline" onClick={() => edit(change)}>
                              Edit
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {waiting.length > 0 && (
          <section className="border-t p-2">
            <h3 className="px-1 pb-1 text-xs font-medium text-muted-foreground">Waiting to sync</h3>
            <ul>
              {waiting.map((change) => {
                const { title, date, project, excerpt } = describeChange(change);
                return (
                  <li key={change.id} className="flex items-center gap-1.5 rounded-md px-1 py-1.5">
                    <ProjectMark project={project} />
                    <span className="min-w-0 truncate">
                      {title}
                      {excerpt && <span className="text-muted-foreground"> · {excerpt}</span>}
                    </span>
                    <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground">{dayLabel(date, today)}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
