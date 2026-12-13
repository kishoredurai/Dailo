"use client";

import { CheckIcon, ClockIcon, InboxIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { lazy, startTransition, Suspense, use, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/date-picker";
import { deleteEntry } from "@/components/entries/entry-actions";
import { EntryContent } from "@/components/entries/entry-content";
import type { EntryEditorHandle } from "@/components/entries/entry-editor";
import { type EntryChange, useQuickEntry } from "@/components/quick-entry-provider";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { DESKTOP_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { getDayEntries, logWork, undoLogWork, updateWorkLog } from "@/lib/actions/work-logs";
import { relativeDayLabel, todayKey } from "@/lib/dates";
import { formatDuration, MAX_DURATION_MINUTES } from "@/lib/duration";
import { appendContent, ENTRY_CONTENT_MAX, normalizeContent } from "@/lib/entry-content";
import { randomId } from "@/lib/ids";
import { projectSlug } from "@/lib/projects";
import { parseDuration } from "@/lib/quick-entry";
import { cn } from "@/lib/utils";
import type { DayLog, DayLogProject } from "@/lib/work-logs";

const EntryEditor = lazy(() =>
  import("@/components/entries/entry-editor").then((module) => ({ default: module.EntryEditor })),
);

const TIME_PRESETS = ["15m", "30m", "45m", "1h", "1h30m", "2h", "3h", "4h"];
const MOBILE_TIMES = ["15m", "30m", "1h", "2h", "4h"];
const DESCRIPTION =
  "Write what you worked on. Type @ to pick a project, # to add time, and #blocker or #note to highlight a line.";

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
    <div className="flex flex-col gap-3 p-4">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-6 w-2/3" />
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
  const { dataPromise, target, emitOptimistic, openQuickEntry, openEntryEditor } = useQuickEntry();
  const { timezone, projects: activeProjects } = use(dataPromise);
  const isDesktop = useMediaQuery(DESKTOP_QUERY, true);
  const editorRef = useRef<EntryEditorHandle>(null);
  const editing = target.mode === "edit" ? target.entry : null;

  // An entry on an archived project keeps that project while it's being edited.
  const projects = useMemo<DayLogProject[]>(() => {
    const own = editing?.project;
    return own && !activeProjects.some((project) => project.id === own.id) ? [...activeProjects, own] : activeProjects;
  }, [activeProjects, editing]);

  const [today] = useState(() => todayKey(timezone));
  const [date, setDate] = useState(() => (target.mode === "edit" ? target.entry.workDate : (target.date ?? today)));
  const [projectId, setProjectId] = useState<string | null>(() =>
    target.mode === "edit" ? (target.entry.project?.id ?? null) : (target.projectId ?? null),
  );
  // When logging, the time this save adds; when editing, the entry's total.
  const [minutes, setMinutes] = useState(target.mode === "edit" ? target.durationMinutes : 0);
  const [error, setError] = useState<string | null>(null);
  const [entriesByDate, setEntriesByDate] = useState<Record<string, DayLog[]>>({});

  const dayEntries = entriesByDate[date];
  const slotEntry = dayEntries?.find((entry) => inSlot(entry, projectId) && entry.id !== editing?.id) ?? null;
  const project = projects.find((candidate) => candidate.id === projectId) ?? null;
  const projectName = project?.name ?? "General";
  const dayLabel = relativeDayLabel(date, today);

  useEffect(() => {
    if (entriesByDate[date]) return;
    let cancelled = false;
    getDayEntries(date).then(
      (entries) => {
        if (!cancelled) setEntriesByDate((current) => ({ ...current, [date]: entries }));
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [date, entriesByDate]);

  function showError(message: string) {
    setError(message);
    editorRef.current?.focus();
  }

  /** The draft as it stands, with any @project and #time still in the text applied. */
  function takeDraft(): Draft {
    const lifted = editorRef.current?.takeTokens() ?? { project: null, minutes: 0 };
    const draft = {
      content: normalizeContent(editorRef.current?.getMarkdown() ?? ""),
      projectId: lifted.project ? lifted.project.id : projectId,
      minutes: Math.min(minutes + lifted.minutes, MAX_DURATION_MINUTES),
    };
    setProjectId(draft.projectId);
    setMinutes(draft.minutes);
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
    const clientId = randomId();
    const optimistic: DayLog = existing
      ? { ...existing, content, durationMinutes: total }
      : { id: clientId, content, durationMinutes: total, workDate: date, project: entryProject };
    const description = [
      draft.minutes ? `+${formatDuration(draft.minutes)}` : null,
      existing ? `${formatDuration(total)} in total` : null,
      date === today ? null : relativeDayLabel(date, today),
    ]
      .filter(Boolean)
      .join(" · ");

    startTransition(async () => {
      emitOptimistic([{ type: "upsert", entry: optimistic }]);
      const input = { content: draft.content, projectId: draft.projectId, durationMinutes: draft.minutes, workDate: date };
      const result = await logWork(input, clientId).catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? "Couldn't save your entry.", {
          action: { label: "Edit", onClick: () => openQuickEntry({ text: draft.content, date, projectId: draft.projectId }) },
        });
        return;
      }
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

    if (!keepOpen) return onClose();
    setEntriesByDate((current) => ({ ...current, [date]: withEntry(current[date] ?? [], optimistic) }));
    editorRef.current?.setContent("");
    setProjectId(null);
    setMinutes(0);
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

    startTransition(async () => {
      emitOptimistic(changes);
      const input = { content: draft.content, projectId: draft.projectId, durationMinutes: draft.minutes, workDate: date };
      const result = await updateWorkLog(entry.id, input).catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? "Couldn't save the entry.", {
          action: {
            label: "Edit",
            onClick: () => openEntryEditor(entry, { content: draft.content, durationMinutes: draft.minutes }),
          },
        });
        return;
      }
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
      durationMinutes: Math.min(slotEntry.durationMinutes + minutes, MAX_DURATION_MINUTES),
    });
  }

  function remove(entry: DayLog) {
    deleteEntry(entry, emitOptimistic);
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
      <AnimatePresence initial={false}>
        {!editing && slotEntry && (
          <motion.div
            key={slotEntry.id}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden rounded-t-xl border-b bg-muted/40"
          >
            <div className="px-4 pt-3 pb-2.5">
              <div className="flex items-center gap-2 text-xs">
                <span className="truncate font-medium">
                  Adding to {projectName} · {dayLabel}
                </span>
                {slotEntry.durationMinutes > 0 && (
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {formatDuration(slotEntry.durationMinutes)} logged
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
          editing ? "What did you work on?" : "What did you work on? Type @ for a project and # for time."
        }
        invalid={Boolean(error)}
        onProject={(picked) => {
          setProjectId(picked.id);
          setError(null);
        }}
        onAddMinutes={(added) => {
          setMinutes((current) => Math.min(current + added, MAX_DURATION_MINUTES));
          setError(null);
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
        <TimePicker
          minutes={minutes}
          adding={!editing}
          logged={!editing ? slotEntry?.durationMinutes : undefined}
          onChange={setMinutes}
        />
        <div className="ml-auto">
          <DatePicker value={date} today={today} onChange={setDate} />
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
            {MOBILE_TIMES.map((value) => {
              const preset = parseDuration(value) ?? 0;
              return (
                <Pill
                  key={value}
                  active={minutes === preset}
                  onClick={() => setMinutes(minutes === preset ? 0 : preset)}
                  className="flex-1 justify-center tabular-nums"
                >
                  {editing ? value : `+${value}`}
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

function TimePicker({
  minutes,
  adding,
  logged,
  onChange,
}: {
  minutes: number;
  /** Logging adds time to the day's entry; editing sets the entry's total. */
  adding: boolean;
  logged?: number;
  onChange: (minutes: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const label = minutes ? `${adding ? "+" : ""}${formatDuration(minutes)}` : adding ? "Add time" : "No time";

  function apply(value: number) {
    onChange(value);
    setOpen(false);
  }

  function applyTyped() {
    const value = parseDuration(text.replace(/\s+/g, ""));
    if (value === null) setInvalid(true);
    else apply(value);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        setText(minutes ? formatDuration(minutes) : "");
        setInvalid(false);
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className={cn("gap-1.5 text-xs tabular-nums", minutes > 0 && "bg-muted")}>
          <ClockIcon />
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-3">
        <p className="text-xs font-medium">{adding ? "Time to add" : "Time spent"}</p>
        {logged ? (
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {formatDuration(logged)} logged so far{minutes ? ` · ${formatDuration(logged + minutes)} after this` : ""}
          </p>
        ) : null}
        <div className="mt-2 grid grid-cols-4 gap-1">
          {TIME_PRESETS.map((preset) => {
            const value = parseDuration(preset) ?? 0;
            return (
              <Button
                key={preset}
                type="button"
                variant={value === minutes ? "default" : "outline"}
                size="xs"
                className="tabular-nums"
                onClick={() => apply(value)}
              >
                {formatDuration(value)}
              </Button>
            );
          })}
        </div>
        <div className="mt-2 flex gap-1">
          <Input
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setInvalid(false);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              applyTyped();
            }}
            placeholder="e.g. 1h 15m"
            aria-label={adding ? "Time to add" : "Time spent"}
            aria-invalid={invalid || undefined}
            className="h-8 text-xs"
          />
          <Button type="button" size="sm" variant="secondary" onClick={applyTyped}>
            Set
          </Button>
        </div>
        {invalid && <p className="mt-1 text-xs text-destructive">Try 45m, 1h, 1.5h or 1h30m.</p>}
        {minutes > 0 && (
          <Button type="button" variant="ghost" size="xs" className="mt-1 w-full" onClick={() => apply(0)}>
            Clear
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
