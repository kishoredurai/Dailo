"use client";

import {
  CalendarIcon,
  CheckCircle2Icon,
  CircleDashedIcon,
  CircleIcon,
  ClockIcon,
  InboxIcon,
  NotebookPenIcon,
  SparklesIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { startTransition, Suspense, use, useEffect, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useQuickEntry } from "@/components/quick-entry-provider";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Kbd } from "@/components/ui/kbd";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DESKTOP_QUERY, useMediaQuery } from "@/hooks/use-media-query";
import { createWorkLog, deleteWorkLog } from "@/lib/actions/work-logs";
import { addDays, relativeDayLabel, todayKey } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { projectSlug } from "@/lib/projects";
import {
  parseDuration,
  parseQuickEntry,
  replaceToken,
  setToken,
  stripStatusTokens,
  suggestProjects,
  tokenAtCaret,
} from "@/lib/quick-entry";
import { cn } from "@/lib/utils";
import { STATUS_LABELS, type TaskStatus, type WorkLogInput } from "@/lib/work-logs";

const DURATION_PRESETS = ["15m", "30m", "45m", "1h", "1h30m", "2h", "3h", "4h"];
const MOBILE_DURATIONS = ["15m", "30m", "1h", "2h", "4h"];

const STATUS_ICONS: Record<TaskStatus, typeof CircleIcon> = {
  TODO: CircleIcon,
  IN_PROGRESS: CircleDashedIcon,
  DONE: CheckCircle2Icon,
};

type Suggestion = { key: string; value: string; label: string; hint: string; color?: string };

/** Not crypto.randomUUID(): that needs a secure context, and phones on a LAN dev server don't have one. */
const tempId = () => `temp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function QuickEntryModal() {
  const { open, setOpen, session } = useQuickEntry();
  const isDesktop = useMediaQuery(DESKTOP_QUERY, true);
  const escapeHandlerRef = useRef<() => boolean>(() => false);

  const form = (
    <Suspense fallback={<FormSkeleton />}>
      <QuickEntryForm key={session} onClose={() => setOpen(false)} escapeHandlerRef={escapeHandlerRef} />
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
          className="top-[15%] translate-y-0 gap-0 overflow-visible p-0 sm:max-w-xl"
        >
          <DialogTitle className="sr-only">Log work</DialogTitle>
          <DialogDescription className="sr-only">
            Describe what you worked on. Type @ to pick a project and # to add time.
          </DialogDescription>
          {form}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerContent onEscapeKeyDown={onEscapeKeyDown}>
        <DrawerTitle className="sr-only">Log work</DrawerTitle>
        <DrawerDescription className="sr-only">
          Describe what you worked on. Type @ to pick a project and # to add time.
        </DrawerDescription>
        {form}
      </DrawerContent>
    </Drawer>
  );
}

function FormSkeleton() {
  return (
    <div className="flex flex-col gap-3 p-4">
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-6 w-2/3" />
    </div>
  );
}

function QuickEntryForm({
  onClose,
  escapeHandlerRef,
}: {
  onClose: () => void;
  escapeHandlerRef: React.RefObject<() => boolean>;
}) {
  const { dataPromise, initialText, initialDate, emitOptimistic, openQuickEntry } = useQuickEntry();
  const { timezone, projects } = use(dataPromise);
  const isDesktop = useMediaQuery(DESKTOP_QUERY, true);
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const [today] = useState(() => todayKey(timezone));
  const [text, setText] = useState(initialText);
  const [caret, setCaret] = useState(initialText.length);
  const [date, setDate] = useState(initialDate ?? today);
  const [statusChoice, setStatusChoice] = useState<TaskStatus>("DONE");
  const [notes, setNotes] = useState("");
  const [showNotes, setShowNotes] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dismissedTokenStart, setDismissedTokenStart] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(() => parseQuickEntry(text, projects), [text, projects]);
  const status = parsed.status ?? statusChoice;
  const token = tokenAtCaret(text, caret);
  const tokenKind = token?.kind;
  const tokenQuery = token?.query ?? "";

  const suggestions = useMemo<Suggestion[]>(() => {
    if (!tokenKind) return [];
    if (tokenKind === "project") {
      return suggestProjects(tokenQuery, projects).map((project) => ({
        key: project.id,
        value: `@${projectSlug(project.name)}`,
        label: project.name,
        hint: `@${projectSlug(project.name)}`,
        color: project.colorHex,
      }));
    }
    const query = tokenQuery.toLowerCase();
    const presets = DURATION_PRESETS.filter((preset) => preset.startsWith(query));
    const typed = parseDuration(query);
    const values =
      typed !== null && !presets.some((preset) => parseDuration(preset) === typed) ? [query, ...presets] : presets;
    return values.map((value) => ({
      key: value,
      value: `#${value}`,
      label: `#${value}`,
      hint: formatDuration(parseDuration(value) ?? 0),
    }));
  }, [tokenKind, tokenQuery, projects]);

  const suggestionsOpen = token !== null && suggestions.length > 0 && dismissedTokenStart !== token.start;
  const highlighted = Math.min(activeIndex, suggestions.length - 1);

  useEffect(() => {
    escapeHandlerRef.current = () => {
      if (!suggestionsOpen || !token) return false;
      setDismissedTokenStart(token.start);
      return true;
    };
  });

  function updateText(next: string, nextCaret = next.length) {
    setText(next);
    setCaret(nextCaret);
    setActiveIndex(0);
    if (error) setError(null);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(nextCaret, nextCaret);
    });
  }

  function accept(suggestion: Suggestion) {
    if (!token) return;
    const next = replaceToken(text, token, suggestion.value);
    updateText(next.text, next.caret);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (suggestionsOpen) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActiveIndex((highlighted + step + suggestions.length) % suggestions.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        accept(suggestions[highlighted]);
        return;
      }
    }
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit(event.shiftKey);
    }
  }

  function submit(keepOpen: boolean) {
    if (!parsed.title) {
      setError("Describe what you worked on.");
      inputRef.current?.focus();
      return;
    }

    const input: WorkLogInput = {
      title: parsed.title,
      notes: notes.trim() || null,
      projectId: parsed.project?.id ?? null,
      status,
      durationMinutes: parsed.durationMinutes ?? 0,
      workDate: date,
    };
    const draft = { ...input, id: tempId(), notes: input.notes ?? null, project: parsed.project };
    const originalText = text;
    const summary = [
      parsed.project?.name ?? "General",
      input.durationMinutes ? formatDuration(input.durationMinutes) : null,
      date === today ? null : relativeDayLabel(date, today),
    ]
      .filter(Boolean)
      .join(" · ");

    startTransition(async () => {
      emitOptimistic(draft);
      const result = await createWorkLog(input).catch(() => null);
      if (!result?.ok) {
        toast.error(result?.error ?? "Couldn't save your entry.", {
          action: { label: "Edit", onClick: () => openQuickEntry({ text: originalText, date }) },
        });
        return;
      }
      toast.success(`Logged “${input.title}”`, {
        description: summary,
        action: {
          label: "Undo",
          onClick: () =>
            startTransition(async () => {
              const undone = await deleteWorkLog(result.data.id).catch(() => null);
              if (!undone?.ok) toast.error(undone?.error ?? "Couldn't undo that entry.");
            }),
        },
      });
    });

    if (keepOpen) {
      setNotes("");
      setShowNotes(false);
      updateText("");
    } else {
      onClose();
    }
  }

  const listboxId = `${id}-suggestions`;

  return (
    <form
      className="flex flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        submit(false);
      }}
    >
      <div className="relative">
        <div className="flex items-center gap-3 px-4">
          <SparklesIcon className="size-4 shrink-0 text-primary" />
          <input
            ref={inputRef}
            value={text}
            onChange={(event) => updateText(event.target.value, event.target.selectionStart ?? event.target.value.length)}
            onSelect={(event) => setCaret(event.currentTarget.selectionStart ?? 0)}
            onKeyDown={onKeyDown}
            placeholder="What did you work on?"
            aria-label="What did you work on?"
            role="combobox"
            aria-expanded={suggestionsOpen}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={suggestionsOpen ? `${listboxId}-${highlighted}` : undefined}
            aria-invalid={error ? true : undefined}
            autoComplete="off"
            autoFocus
            enterKeyHint="done"
            className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
        </div>

        <AnimatePresence>
          {suggestionsOpen && (
            <motion.ul
              id={listboxId}
              role="listbox"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.12 }}
              className="absolute inset-x-3 top-full z-10 max-h-64 overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg"
            >
              {suggestions.map((suggestion, index) => (
                <li
                  key={suggestion.key}
                  id={`${listboxId}-${index}`}
                  role="option"
                  aria-selected={index === highlighted}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    accept(suggestion);
                  }}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm",
                    index === highlighted && "bg-accent text-accent-foreground",
                  )}
                >
                  {suggestion.color ? (
                    <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: suggestion.color }} />
                  ) : (
                    <ClockIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="truncate">{suggestion.label}</span>
                  <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">{suggestion.hint}</span>
                </li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
      </div>

      {error && <p className="px-4 pb-2 text-sm text-destructive">{error}</p>}

      <div className="flex flex-wrap items-center gap-1.5 border-t px-3 py-2.5">
        <span
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium",
            parsed.project ? "bg-muted" : "text-muted-foreground",
          )}
        >
          {parsed.project ? (
            <span className="size-2 rounded-full" style={{ backgroundColor: parsed.project.colorHex }} />
          ) : (
            <InboxIcon className="size-3.5" />
          )}
          {parsed.project?.name ?? "General"}
        </span>
        <span
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium tabular-nums",
            parsed.durationMinutes ? "bg-muted" : "text-muted-foreground",
          )}
        >
          <ClockIcon className="size-3.5" />
          {parsed.durationMinutes ? formatDuration(parsed.durationMinutes) : "No time"}
        </span>

        <div className="ml-auto flex items-center gap-1">
          <ToggleGroup
            type="single"
            size="sm"
            value={status}
            onValueChange={(value) => {
              if (!value) return;
              setStatusChoice(value as TaskStatus);
              if (parsed.status) updateText(stripStatusTokens(text));
            }}
            aria-label="Status"
          >
            {(["DONE", "IN_PROGRESS", "TODO"] as const).map((value) => {
              const Icon = STATUS_ICONS[value];
              return (
                <ToggleGroupItem key={value} value={value} aria-label={STATUS_LABELS[value]} title={STATUS_LABELS[value]}>
                  <Icon />
                  <span className="sr-only sm:not-sr-only">{STATUS_LABELS[value]}</span>
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
          <DatePicker value={date} today={today} onChange={setDate} />
        </div>
      </div>

      {parsed.unknownHandles.length > 0 && (
        <p className="px-4 pb-2.5 text-xs text-muted-foreground">
          <span className="font-mono">@{parsed.unknownHandles[0]}</span> isn&apos;t one of your projects, so it stays in
          the title.
        </p>
      )}

      {!isDesktop && (
        <div className="flex flex-col gap-2 border-t px-3 py-2.5">
          {projects.length > 0 && (
            <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-0.5">
              {projects.map((project) => (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => updateText(setToken(text, "project", `@${projectSlug(project.name)}`, projects))}
                  className={cn(
                    "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium",
                    parsed.project?.id === project.id && "border-primary bg-primary/10",
                  )}
                >
                  <span className="size-2 rounded-full" style={{ backgroundColor: project.colorHex }} />
                  {project.name}
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-1.5">
            {MOBILE_DURATIONS.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => updateText(setToken(text, "duration", `#${value}`, projects))}
                className={cn(
                  "inline-flex h-8 flex-1 items-center justify-center rounded-full border text-xs font-medium tabular-nums",
                  parsed.durationMinutes === parseDuration(value) && "border-primary bg-primary/10",
                )}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
      )}

      <AnimatePresence initial={false}>
        {showNotes && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t"
          >
            <Textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Notes, links or context (optional)"
              aria-label="Notes"
              rows={3}
              className="resize-none rounded-none border-0 shadow-none focus-visible:ring-0"
            />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex items-center gap-2 rounded-b-xl border-t bg-muted/40 px-3 py-2">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => setShowNotes((visible) => !visible)}
          className="text-muted-foreground"
        >
          <NotebookPenIcon />
          {showNotes ? "Hide notes" : "Add notes"}
        </Button>
        {isDesktop ? (
          <div className="ml-auto hidden items-center gap-3 text-xs text-muted-foreground sm:flex">
            <span>
              <Kbd>@</Kbd> project <Kbd>#</Kbd> time
            </span>
            <span>
              <Kbd>↵</Kbd> save <Kbd>⇧↵</Kbd> save &amp; add another
            </span>
          </div>
        ) : (
          <Button type="submit" size="sm" className="ml-auto">
            Save entry
          </Button>
        )}
      </div>
    </form>
  );
}

function keyToLocalDate(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function localDateToKey(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function DatePicker({ value, today, onChange }: { value: string; today: string; onChange: (date: string) => void }) {
  const [open, setOpen] = useState(false);
  const pick = (date: string) => {
    onChange(date);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-xs">
          <CalendarIcon />
          {relativeDayLabel(value, today)}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-0">
        <div className="flex gap-1 border-b p-2">
          <Button type="button" variant="outline" size="xs" onClick={() => pick(today)}>
            Today
          </Button>
          <Button type="button" variant="outline" size="xs" onClick={() => pick(addDays(today, -1))}>
            Yesterday
          </Button>
        </div>
        <Calendar
          mode="single"
          selected={keyToLocalDate(value)}
          defaultMonth={keyToLocalDate(value)}
          onSelect={(date) => date && pick(localDateToKey(date))}
          weekStartsOn={1}
        />
      </PopoverContent>
    </Popover>
  );
}
