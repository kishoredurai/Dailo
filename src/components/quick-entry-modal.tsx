"use client";

import { CheckIcon, ClockIcon, InboxIcon, MinusIcon, PencilIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { lazy, startTransition, Suspense, use, useEffect, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/date-picker";
import { deleteEntry } from "@/components/entries/entry-actions";
import { EntryContent } from "@/components/entries/entry-content";
import type { EntryEditorHandle } from "@/components/entries/entry-editor";
import { type EntryChange, useQuickEntry } from "@/components/quick-entry-provider";
import { toastKept, useOutbox } from "@/components/sync/outbox-provider";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Kbd } from "@/components/ui/kbd";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { DESKTOP_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { getDayEntries, logWork, undoLogWork, updateWorkLog } from "@/lib/actions/work-logs";
import { daysBetween, formatDateKey, relativeDayLabel, todayKey } from "@/lib/dates";
import { formatDuration, formatHours, MAX_DURATION_MINUTES } from "@/lib/duration";
import { appendContent, ENTRY_CONTENT_MAX, normalizeContent } from "@/lib/entry-content";
import { randomId } from "@/lib/ids";
import { entryState, type NewChange, withPending } from "@/lib/outbox";
import { projectSlug } from "@/lib/projects";
import { parseDuration } from "@/lib/quick-entry";
import { cn } from "@/lib/utils";
import { type DayLog, type DayLogProject, editWindow, isEditableDate } from "@/lib/work-logs";

const EntryEditor = lazy(() =>
  import("@/components/entries/entry-editor").then((module) => ({ default: module.EntryEditor })),
);

const HOUR_PRESETS = [0.5, 1, 2, 4, 8];
/** A new entry on a project starts as a full working day. */
const PROJECT_DAY_MINUTES = 8 * 60;
const DESCRIPTION =
  "Write what you worked on. Type @ to pick a project, # and a number of hours to add time, and #blocker or #note to highlight a line.";

type Draft = { content: string; projectId: string | null; minutes: number };

const inSlot = (entry: DayLog, projectId: string | null) => (entry.project?.id ?? null) === projectId;

function withEntry(entries: readonly DayLog[], entry: DayLog) {
  return entries.some((existing) => existing.id === entry.id)
    ? entries.map((existing) => (existing.id === entry.id ? entry : existing))
    : [...entries, entry];
}

export function QuickEntryModal() {
  const { open, setOpen, session, target } = useQuickEntry();
  const isDesktop = useMediaQuery(DESKTOP_QUERY, true);
  const escapeHandlerRef = useRef<() => boolean>(() => false);
  const title = target.mode === "edit" ? "Edit entry" : "Log work";

  const form = (
    <Suspense fallback={<FormSkeleton />}>
      <EntryComposer key={session} onClose={() => setOpen(false)} escapeHandlerRef={escapeHandlerRef} />
    </Suspense>
  );
  const onEscapeKeyDown = (event: KeyboardEvent) => {
    if (escapeHandlerRef.current()) event.preventDefault();
  };

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          onEscapeKeyDown={onEscapeKeyDown}
          className="top-[12%] translate-y-0 gap-0 overflow-visible p-0 sm:max-w-2xl"
        >
          <DialogTitle className="sr-only">{title}</DialogTitle>
          <DialogDescription className="sr-only">{DESCRIPTION}</DialogDescription>
          {form}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerContent onEscapeKeyDown={onEscapeKeyDown}>
        <DrawerTitle className="sr-only">{title}</DrawerTitle>
        <DrawerDescription className="sr-only">{DESCRIPTION}</DrawerDescription>
        {form}
      </DrawerContent>
    </Drawer>
  );
}

function FormSkeleton() {
  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-2 border-b px-4 pt-3.5 pb-3">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-3 w-40" />
      </div>
      <div className="flex flex-col gap-3 p-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-6 w-2/3" />
      </div>
    </div>
  );
}

function EntryComposer({
  onClose,
  escapeHandlerRef,
}: {
  onClose: () => void;
  escapeHandlerRef: React.RefObject<() => boolean>;
}) {
  const { dataPromise, target, emitOptimistic, openQuickEntry, openEntryEditor, viewedDay } = useQuickEntry();
  const outbox = useOutbox();
  const { timezone, projects: activeProjects } = use(dataPromise);
  const isDesktop = useMediaQuery(DESKTOP_QUERY, true);
  const editorRef = useRef<EntryEditorHandle>(null);
  const editing = target.mode === "edit" ? target.entry : null;
  // A change kept on this device that the server turned down, which this save takes the place of.
  const replaces = target.replaces;

  // An entry on an archived project keeps that project while it's being edited, as does work brought back to fix.
  const projects = useMemo<DayLogProject[]>(() => {
    const extra = new Map<string, DayLogProject>();
    for (const project of [editing?.project, target.project]) {
      if (project && !activeProjects.some((active) => active.id === project.id)) extra.set(project.id, project);
    }
    return extra.size > 0 ? [...activeProjects, ...extra.values()] : activeProjects;
  }, [activeProjects, editing, target.project]);

  const [today] = useState(() => todayKey(timezone));
  const editable = editWindow(today);
  // Opened from a day that's read-only, new work goes on today instead, and a move to one stays put.
  const [date, setDate] = useState(() => {
    if (target.mode === "edit") {
      return target.workDate && isEditableDate(target.workDate, today) ? target.workDate : target.entry.workDate;
    }
    return target.date && isEditableDate(target.date, today) ? target.date : today;
  });
  const [projectId, setProjectId] = useState<string | null>(() => {
    if (target.mode === "log") return target.projectId ?? null;
    return target.project !== undefined ? (target.project?.id ?? null) : (target.entry.project?.id ?? null);
  });
  // When logging, the time this save adds; when editing, the entry's total.
  const [minutes, setMinutes] = useState(target.durationMinutes ?? 0);
  // Until the hours are set, they follow the suggestion for the chosen project.
  const [timeSet, setTimeSet] = useState(target.durationMinutes !== undefined);
  const [error, setError] = useState<string | null>(null);
  const [entriesByDate, setEntriesByDate] = useState<Record<string, DayLog[]>>({});

  const savedEntries = entriesByDate[date];
  // What the day will hold once the changes kept on this device are synced.
  const dayEntries = useMemo(
    () => savedEntries && withPending(savedEntries, outbox.changes, date),
    [savedEntries, outbox.changes, date],
  );
  const slotEntry = dayEntries?.find((entry) => inSlot(entry, projectId) && entry.id !== editing?.id) ?? null;
  const project = projects.find((candidate) => candidate.id === projectId) ?? null;
  const projectName = project?.name ?? "General";
  const dayLabel = relativeDayLabel(date, today);
  const time = timeSet ? minutes : suggestedMinutes(projectId);

  /** A full day for a new entry on a project; nothing for general work or for adding to an entry. */
  function suggestedMinutes(forProjectId: string | null) {
    if (editing || !forProjectId || !dayEntries) return 0;
    return dayEntries.some((entry) => inSlot(entry, forProjectId)) ? 0 : PROJECT_DAY_MINUTES;
  }

  function setTime(value: number) {
    setMinutes(value);
    setTimeSet(true);
    setError(null);
  }

  useEffect(() => {
    if (entriesByDate[date]) return;
    let cancelled = false;
    getDayEntries(date).then(
      (entries) => {
        if (!cancelled) setEntriesByDate((current) => ({ ...current, [date]: entries }));
      },
      () => {
        // Offline, the page behind the composer still knows the day it shows.
        const viewed = viewedDay();
        if (!cancelled && viewed?.date === date) setEntriesByDate((current) => ({ ...current, [date]: viewed.logs }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [date, entriesByDate, viewedDay]);

  function showError(message: string) {
    setError(message);
    editorRef.current?.focus();
  }

  /** The draft as it stands, with any @project and #time still in the text applied. */
  function takeDraft(): Draft {
    const lifted = editorRef.current?.takeTokens() ?? { project: null, minutes: 0 };
    const draftProjectId = lifted.project ? lifted.project.id : projectId;
    // Time written in the text replaces the suggested full day rather than adding to it.
    const base = timeSet ? minutes : lifted.minutes ? 0 : suggestedMinutes(draftProjectId);
    const draft = {
      content: normalizeContent(editorRef.current?.getMarkdown() ?? ""),
      projectId: draftProjectId,
      minutes: Math.min(base + lifted.minutes, MAX_DURATION_MINUTES),
    };
    setProjectId(draft.projectId);
    setMinutes(draft.minutes);
    setTimeSet(true);
    return draft;
  }

  function submit(keepOpen: boolean) {
    if (!editorRef.current) return;
    const draft = takeDraft();
    if (editing) saveEdit(editing, draft);
    else saveLog(draft, keepOpen);
  }

  function saveLog(draft: Draft, keepOpen: boolean) {
    const existing = dayEntries?.find((entry) => inSlot(entry, draft.projectId)) ?? null;
    if (!draft.content && !(existing && draft.minutes > 0)) {
      return showError(existing ? "Write something or add time first." : "Describe what you worked on.");
    }
    const content = existing ? appendContent(existing.content, draft.content) : draft.content;
    const total = (existing?.durationMinutes ?? 0) + draft.minutes;
    if (total > MAX_DURATION_MINUTES) return showError("That would put the entry over 24 hours.");
    if (content.length > ENTRY_CONTENT_MAX) return showError("That would make the entry too long.");

    const entryProject = projects.find((candidate) => candidate.id === draft.projectId) ?? null;
    const name = entryProject?.name ?? "General";
    const title = existing ? `Added to ${name}` : `Logged to ${name}`;
    const clientId = randomId();
    const optimistic: DayLog = existing
      ? { id: existing.id, ...entryState(existing), content, durationMinutes: total }
      : { id: clientId, content, durationMinutes: total, workDate: date, project: entryProject };
    const description = [
      draft.minutes ? `+${formatDuration(draft.minutes)}` : null,
      existing ? `${formatDuration(total)} in total` : null,
      date === today ? null : relativeDayLabel(date, today),
    ]
      .filter(Boolean)
      .join(" · ");
    const input = { content: draft.content, projectId: draft.projectId, durationMinutes: draft.minutes, workDate: date };
    const change: NewChange = {
      id: clientId,
      kind: "add",
      entryId: clientId,
      into: existing?.id,
      workDate: date,
      project: entryProject,
      content: draft.content,
      durationMinutes: draft.minutes,
    };
    const showFailure = (message: string) =>
      toast.error(message, {
        action: {
          label: "Edit",
          onClick: () =>
            openQuickEntry({ text: draft.content, date, projectId: draft.projectId, durationMinutes: draft.minutes, replaces }),
        },
      });
    /** Keeps the work on this device until it can be synced. */
    const keep = (maybeSent = false) => {
      if (replaces) outbox.discard(replaces);
      if (!outbox.queue({ ...change, sent: maybeSent })) return false;
      toastKept(outbox, title, () => outbox.undo(clientId));
      return true;
    };

    const queued = outbox.shouldQueue();
    if (queued) {
      if (!keep()) return showError("Couldn't keep your entry on this device. Try again.");
    } else {
      const before = savedEntries;
      startTransition(async () => {
        emitOptimistic([{ type: "upsert", entry: optimistic }]);
        const sent = await outbox.send(() => logWork(input, clientId, clientId));
        if (!sent.reached) {
          // The composer's copy of the day showed this save; the kept change shows it from now on.
          setEntriesByDate((current) => {
            const next = { ...current };
            if (before) next[date] = before;
            else delete next[date];
            return next;
          });
          if (!keep(sent.maybeSent)) showFailure("Couldn't save your entry.");
          return;
        }
        const result = sent.result;
        if (!result.ok) {
          showFailure(result.error ?? "Couldn't save your entry.");
          return;
        }
        if (replaces) outbox.discard(replaces);
        const { id, previous, next } = result.data;
        toast.success(previous ? `Added to ${name}` : `Logged to ${name}`, {
          description: description || undefined,
          action: {
            label: "Undo",
            onClick: () =>
              startTransition(async () => {
                const undone = await undoLogWork(id, { previous, next }).catch(() => null);
                if (!undone?.ok) toast.error(undone?.error ?? "Couldn't undo that.");
              }),
          },
        });
      });
    }

    if (!keepOpen) return onClose();
    if (!queued) setEntriesByDate((current) => ({ ...current, [date]: withEntry(current[date] ?? [], optimistic) }));
    editorRef.current?.setContent("");
    setProjectId(null);
    setMinutes(0);
    setTimeSet(false);
    setError(null);
  }

  function saveEdit(entry: DayLog, draft: Draft) {
    if (!draft.content) return showError("Describe what you worked on.");
    const occupant = dayEntries?.find((other) => inSlot(other, draft.projectId) && other.id !== entry.id) ?? null;
    const entryProject = projects.find((candidate) => candidate.id === draft.projectId) ?? null;
    const name = entryProject?.name ?? "General";

    let changes: EntryChange[];
    if (occupant) {
      const merged = {
        ...occupant,
        content: appendContent(occupant.content, draft.content),
        durationMinutes: occupant.durationMinutes + draft.minutes,
      };
      if (merged.durationMinutes > MAX_DURATION_MINUTES) {
        return showError(`Together with your ${name} entry for ${dayLabel}, that's over 24 hours.`);
      }
      if (merged.content.length > ENTRY_CONTENT_MAX) return showError("Merged together, the entry would be too long.");
      changes = [{ type: "remove", id: entry.id }, { type: "upsert", entry: merged }];
    } else {
      changes = [
        { type: "upsert", entry: { ...entry, content: draft.content, durationMinutes: draft.minutes, workDate: date, project: entryProject } },
      ];
    }

    const input = { content: draft.content, projectId: draft.projectId, durationMinutes: draft.minutes, workDate: date };
    const changeId = randomId();
    const change: NewChange = {
      id: changeId,
      kind: "edit",
      entryId: entry.id,
      base: entryState(entry),
      next: { content: draft.content, durationMinutes: draft.minutes, workDate: date, project: entryProject },
    };
    const title = occupant
      ? `Merged into your ${name} entry`
      : date !== entry.workDate
        ? `Moved to ${relativeDayLabel(date, today)}`
        : "Entry saved";
    const showFailure = (message: string) =>
      toast.error(message, {
        action: {
          label: "Edit",
          onClick: () =>
            openEntryEditor(entry, { content: draft.content, durationMinutes: draft.minutes, workDate: date, project: entryProject, replaces }),
        },
      });
    const keep = (maybeSent = false) => {
      if (replaces) outbox.discard(replaces);
      if (!outbox.queue({ ...change, sent: maybeSent })) return false;
      toastKept(outbox, title, () => outbox.undo(changeId));
      return true;
    };

    if (outbox.shouldQueue()) {
      if (!keep()) return showError("Couldn't keep the entry on this device. Try again.");
      return onClose();
    }

    startTransition(async () => {
      emitOptimistic(changes);
      const sent = await outbox.send(() => updateWorkLog(entry.id, input, changeId));
      if (!sent.reached) {
        if (!keep(sent.maybeSent)) showFailure("Couldn't save the entry.");
        return;
      }
      const result = sent.result;
      if (!result.ok) {
        showFailure(result.error ?? "Couldn't save the entry.");
        return;
      }
      if (replaces) outbox.discard(replaces);
      if (result.data.merged) toast.success(`Merged into your ${name} entry`, { description: relativeDayLabel(date, today) });
      else if (date !== entry.workDate) toast.success(`Moved to ${relativeDayLabel(date, today)}`);
      else toast.success("Entry saved");
    });
    onClose();
  }

  function editWholeEntry() {
    if (!slotEntry) return;
    const content = normalizeContent(editorRef.current?.getMarkdown() ?? "");
    openEntryEditor(slotEntry, {
      content: appendContent(slotEntry.content, content),
      durationMinutes: Math.min(slotEntry.durationMinutes + time, MAX_DURATION_MINUTES),
    });
  }

  function remove(entry: DayLog) {
    deleteEntry(entry, emitOptimistic, outbox);
    onClose();
  }

  return (
    <form
      className="flex flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        submit(false);
      }}
    >
      <header className="flex items-center gap-3 border-b px-4 pt-3.5 pb-3">
        <div className="min-w-0 flex-1">
          {/* The dialog's title already says this to screen readers. */}
          <p aria-hidden className="leading-tight font-semibold">
            {editing ? "Edit entry" : slotEntry ? "Add to entry" : "Log work"}
          </p>
          <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            {project ? (
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: project.colorHex }} />
            ) : (
              <InboxIcon className="size-3 shrink-0" />
            )}
            <span className="truncate">{projectName}</span>
            <span aria-hidden>·</span>
            <span className="shrink-0">
              {Math.abs(daysBetween(today, date)) <= 1
                ? `${dayLabel}, ${formatDateKey(date, { month: "short", day: "numeric" })}`
                : dayLabel}
            </span>
          </p>
        </div>
        {isDesktop && (
          <Button type="button" variant="ghost" size="icon-sm" className="-mr-1.5 text-muted-foreground" onClick={onClose} aria-label="Close">
            <XIcon />
          </Button>
        )}
      </header>

      <AnimatePresence initial={false}>
        {!editing && slotEntry && (
          <motion.div
            key={slotEntry.id}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden border-b bg-muted/40"
          >
            <div className="px-4 pt-3 pb-2.5">
              <div className="flex items-center gap-2 text-xs">
                <span className="truncate font-medium">Already logged</span>
                {slotEntry.durationMinutes > 0 && (
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {formatDuration(slotEntry.durationMinutes)}
                  </span>
                )}
                <Button type="button" variant="ghost" size="xs" className="-my-1 ml-auto shrink-0" onClick={editWholeEntry}>
                  <PencilIcon />
                  Edit entry
                </Button>
              </div>
              <EntryContent content={slotEntry.content} className="mt-1.5 max-h-32 overflow-y-auto text-muted-foreground" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <EntryEditor
        ref={editorRef}
        initialContent={target.mode === "edit" ? target.content : target.text}
        projects={projects}
        label={editing ? "Entry" : "What did you work on?"}
        placeholder={
          editing ? "What did you work on?" : "What did you work on? Type @ for a project and # for hours."
        }
        invalid={Boolean(error)}
        onProject={(picked) => {
          setProjectId(picked.id);
          setError(null);
        }}
        onAddMinutes={(added) => {
          // Time written in the text replaces the suggested full day rather than adding to it.
          setTime(Math.min((timeSet ? minutes : 0) + added, MAX_DURATION_MINUTES));
        }}
        onSubmit={submit}
        escapeHandlerRef={escapeHandlerRef}
      />

      {error && (
        <p role="alert" className="px-4 pb-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-1.5 border-t px-3 py-2">
        <ProjectPicker projects={projects} value={projectId} onChange={setProjectId} />
        <HoursField minutes={time} logged={!editing ? slotEntry?.durationMinutes : undefined} onChange={setTime} />
        <div className="ml-auto">
          <DatePicker value={date} today={today} min={editable.first} max={editable.last} onChange={setDate} />
        </div>
      </div>

      {editing && slotEntry && (
        <p className="border-t bg-amber-500/10 px-4 py-2 text-xs">
          You already have a {projectName} entry for {dayLabel}. Saving adds this one to it.
        </p>
      )}

      {!isDesktop && (
        <div className="flex flex-col gap-2 border-t px-3 py-2.5">
          {projects.length > 0 && (
            <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-0.5">
              <Pill active={projectId === null} onClick={() => setProjectId(null)}>
                <InboxIcon className="size-3" />
                General
              </Pill>
              {projects.map((candidate) => (
                <Pill key={candidate.id} active={projectId === candidate.id} onClick={() => setProjectId(candidate.id)}>
                  <span className="size-2 rounded-full" style={{ backgroundColor: candidate.colorHex }} />
                  {candidate.name}
                </Pill>
              ))}
            </div>
          )}
          <div className="flex gap-1.5">
            {HOUR_PRESETS.map((hours) => {
              const preset = hours * 60;
              return (
                <Pill
                  key={hours}
                  active={time === preset}
                  onClick={() => setTime(time === preset ? 0 : preset)}
                  className="flex-1 justify-center tabular-nums"
                >
                  {!editing && slotEntry ? "+" : ""}
                  {hours}h
                </Pill>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 rounded-b-xl border-t bg-muted/40 px-3 py-2">
        {editing && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => remove(editing)}
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2Icon />
            Delete
          </Button>
        )}
        <div className="ml-auto flex items-center gap-3">
          {isDesktop && (
            <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
              <Kbd>⌘↵</Kbd> save
              {!editing && (
                <>
                  <Kbd className="ml-1.5">⇧⌘↵</Kbd> save &amp; add another
                </>
              )}
            </span>
          )}
          <Button type="submit" size="sm">
            {editing ? "Save changes" : slotEntry ? "Add to entry" : "Save entry"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function Pill({
  active,
  onClick,
  className,
  children,
}: {
  active: boolean;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium",
        active && "border-primary bg-primary/10",
        className,
      )}
    >
      {children}
    </button>
  );
}

function ProjectPicker({
  projects,
  value,
  onChange,
}: {
  projects: readonly DayLogProject[];
  value: string | null;
  onChange: (projectId: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = projects.find((project) => project.id === value) ?? null;
  const choose = (projectId: string | null) => {
    onChange(projectId);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className={cn("gap-1.5 text-xs", selected && "bg-muted")}>
          {selected ? (
            <span className="size-2 rounded-full" style={{ backgroundColor: selected.colorHex }} />
          ) : (
            <InboxIcon />
          )}
          {selected?.name ?? "General"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-0">
        <Command>
          <CommandInput placeholder="Find a project…" />
          <CommandList>
            <CommandEmpty>No project matches.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="general" keywords={["General"]} onSelect={() => choose(null)}>
                <InboxIcon />
                General
                {value === null && <CheckIcon className="ml-auto" />}
              </CommandItem>
              {projects.map((project) => (
                <CommandItem
                  key={project.id}
                  value={project.id}
                  keywords={[project.name, projectSlug(project.name)]}
                  onSelect={() => choose(project.id)}
                >
                  <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: project.colorHex }} />
                  <span className="truncate">{project.name}</span>
                  {value === project.id && <CheckIcon className="ml-auto" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Minutes for what's typed in the hours box: empty or zero is no time, null if it isn't a time. */
function readHours(text: string): number | null {
  const value = text.trim();
  return /^0*(?:[.,]0*)?$/.test(value) ? 0 : parseDuration(value);
}

/** Hours as a plain number, so 5 is five hours and 0.5 half an hour. */
function HoursField({
  minutes,
  logged,
  onChange,
}: {
  /** The entry's hours, or the hours being added when the day already has this entry. */
  minutes: number;
  logged?: number;
  onChange: (minutes: number) => void;
}) {
  const id = useId();
  const [text, setText] = useState(() => (minutes ? formatHours(minutes) : ""));
  const [invalid, setInvalid] = useState(false);
  // A change from elsewhere (a preset, #time in the text, the suggested full day) replaces what's typed.
  const [synced, setSynced] = useState(minutes);
  if (minutes !== synced) {
    setSynced(minutes);
    if (readHours(text) !== minutes) {
      setText(minutes ? formatHours(minutes) : "");
      setInvalid(false);
    }
  }

  function type(value: string) {
    setText(value);
    const parsed = readHours(value);
    // "5." is on its way to "5.5", so it only counts as wrong once the box is left.
    setInvalid(parsed === null && !/^\d+[.,]$/.test(value.trim()));
    if (parsed === null) return;
    setSynced(parsed);
    onChange(parsed);
  }

  function step(delta: number) {
    onChange(Math.min(Math.max(Math.round((minutes + delta) / 30) * 30, 0), MAX_DURATION_MINUTES));
  }

  return (
    <div className="flex items-center gap-1.5">
      <label htmlFor={id} className="flex items-center gap-1.5 pl-2 text-xs font-medium text-muted-foreground">
        <ClockIcon className="size-3.5" />
        {logged !== undefined ? "Add hours" : "Hours"}
      </label>
      <div
        className={cn(
          "flex h-8 items-center rounded-lg border bg-background transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
          invalid && "border-destructive ring-3 ring-destructive/20",
        )}
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="ml-0.5 text-muted-foreground"
          onClick={() => step(-30)}
          disabled={minutes <= 0}
          aria-label="Half an hour less"
        >
          <MinusIcon />
        </Button>
        <input
          id={id}
          value={text}
          onChange={(event) => type(event.target.value)}
          onBlur={() => {
            if (readHours(text) !== null) return;
            setText(minutes ? formatHours(minutes) : "");
            setInvalid(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && readHours(text) === null) event.preventDefault();
          }}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-invalid={invalid || undefined}
          className="w-11 bg-transparent text-center text-base font-medium tabular-nums outline-none placeholder:text-muted-foreground sm:text-sm"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="mr-0.5 text-muted-foreground"
          onClick={() => step(30)}
          disabled={minutes >= MAX_DURATION_MINUTES}
          aria-label="Half an hour more"
        >
          <PlusIcon />
        </Button>
      </div>
      {logged ? (
        <span className="text-xs text-muted-foreground tabular-nums">
          {formatDuration(logged)} logged{minutes ? ` · ${formatDuration(logged + minutes)} after` : ""}
        </span>
      ) : null}
    </div>
  );
}
