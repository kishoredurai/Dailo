"use client";

import { InboxIcon } from "lucide-react";
import { Suspense, use, useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/date-picker";
import { useQuickEntry } from "@/components/quick-entry-provider";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogFooter,
} from "@/components/responsive-dialog";
import { STATUS_ICONS } from "@/components/status-icon";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { FieldErrors } from "@/lib/action-result";
import { updateWorkLog } from "@/lib/actions/work-logs";
import { relativeDayLabel } from "@/lib/dates";
import { formatDuration } from "@/lib/duration";
import { parseDuration } from "@/lib/quick-entry";
import { type DayLog, STATUS_LABELS, TASK_STATUSES, type TaskStatus, WORK_LOG_TITLE_MAX } from "@/lib/work-logs";

const GENERAL = "general";

type WorkLogEditDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  log: DayLog | null;
  today: string;
};

export function WorkLogEditDialog({ open, onOpenChange, log, today }: WorkLogEditDialogProps) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Edit entry"
      description="Change what you did, when, and for how long."
    >
      {log && (
        <Suspense fallback={<Skeleton className="mx-4 h-64 sm:mx-0" />}>
          <WorkLogForm key={log.id} log={log} today={today} onSaved={() => onOpenChange(false)} />
        </Suspense>
      )}
    </ResponsiveDialog>
  );
}

/** "" means no time; otherwise the same formats quick entry accepts, spaces allowed. */
function parseDurationField(value: string): number | null {
  const compact = value.replace(/\s+/g, "");
  return compact === "" ? 0 : parseDuration(compact);
}

function WorkLogForm({ log, today, onSaved }: { log: DayLog; today: string; onSaved: () => void }) {
  const { dataPromise } = useQuickEntry();
  const { projects } = use(dataPromise);
  const id = useId();
  const [title, setTitle] = useState(log.title);
  const [projectId, setProjectId] = useState(log.project?.id ?? GENERAL);
  const [duration, setDuration] = useState(log.durationMinutes ? formatDuration(log.durationMinutes) : "");
  const [status, setStatus] = useState<TaskStatus>(log.status);
  const [workDate, setWorkDate] = useState(log.workDate);
  const [notes, setNotes] = useState(log.notes ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, startTransition] = useTransition();

  // An entry can belong to an archived project, which quick entry no longer offers.
  const projectOptions =
    log.project && !projects.some((project) => project.id === log.project?.id) ? [...projects, log.project] : projects;
  const minutes = parseDurationField(duration);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (minutes === null) {
      setErrors({ durationMinutes: ["Use a format like 45m, 1h 30m or 1.5h."] });
      return;
    }

    startTransition(async () => {
      const result = await updateWorkLog(log.id, {
        title,
        notes,
        projectId: projectId === GENERAL ? null : projectId,
        status,
        durationMinutes: minutes,
        workDate,
      }).catch(() => null);
      if (!result) {
        toast.error("Something went wrong. Please try again.");
        return;
      }
      if (!result.ok) {
        const fieldErrors = result.fieldErrors ?? {};
        setErrors(fieldErrors);
        if (Object.keys(fieldErrors).length === 0) toast.error(result.error);
        return;
      }
      toast.success(workDate === log.workDate ? "Entry updated" : `Moved to ${relativeDayLabel(workDate, today)}`);
      onSaved();
    });
  }

  const clearError = (field: string) => {
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  };
  const fieldError = (field: string) =>
    errors[field] ? <FieldError errors={errors[field].map((message) => ({ message }))} /> : null;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <ResponsiveDialogBody>
        <FieldGroup>
          <Field data-invalid={errors.title ? true : undefined}>
            <FieldLabel htmlFor={`${id}-title`}>What did you work on?</FieldLabel>
            <Input
              id={`${id}-title`}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                clearError("title");
              }}
              maxLength={WORK_LOG_TITLE_MAX}
              aria-invalid={errors.title ? true : undefined}
              autoComplete="off"
              required
            />
            {fieldError("title")}
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field>
              <FieldLabel htmlFor={`${id}-project`}>Project</FieldLabel>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger id={`${id}-project`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value={GENERAL}>
                    <InboxIcon className="text-muted-foreground" />
                    General
                  </SelectItem>
                  {projectOptions.length > 0 && <SelectSeparator />}
                  {projectOptions.map((project) => (
                    <SelectItem key={project.id} value={project.id}>
                      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: project.colorHex }} />
                      {project.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field data-invalid={errors.durationMinutes ? true : undefined}>
              <FieldLabel htmlFor={`${id}-duration`}>Time</FieldLabel>
              <Input
                id={`${id}-duration`}
                value={duration}
                onChange={(event) => {
                  setDuration(event.target.value);
                  clearError("durationMinutes");
                }}
                placeholder="e.g. 1h 30m"
                aria-invalid={errors.durationMinutes ? true : undefined}
                autoComplete="off"
                inputMode="text"
              />
              {fieldError("durationMinutes") ??
                (minutes === null ? (
                  <FieldDescription>Try 45m, 1h 30m or 1.5h</FieldDescription>
                ) : minutes > 0 && formatDuration(minutes) !== duration.trim() ? (
                  <FieldDescription>= {formatDuration(minutes)}</FieldDescription>
                ) : null)}
            </Field>
          </div>

          <div className="grid grid-cols-[1fr_auto] items-end gap-4">
            <Field>
              <FieldLabel id={`${id}-status`}>Status</FieldLabel>
              <ToggleGroup
                type="single"
                variant="outline"
                spacing={0}
                value={status}
                onValueChange={(value) => value && setStatus(value as TaskStatus)}
                aria-labelledby={`${id}-status`}
                className="w-full"
              >
                {TASK_STATUSES.map((value) => {
                  const Icon = STATUS_ICONS[value];
                  return (
                    <ToggleGroupItem key={value} value={value} className="flex-1" aria-label={STATUS_LABELS[value]}>
                      <Icon />
                      <span className="hidden sm:inline">{STATUS_LABELS[value]}</span>
                    </ToggleGroupItem>
                  );
                })}
              </ToggleGroup>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-date`}>Day</FieldLabel>
              <DatePicker id={`${id}-date`} value={workDate} today={today} onChange={setWorkDate} variant="outline" />
            </Field>
          </div>

          <Field data-invalid={errors.notes ? true : undefined}>
            <FieldLabel htmlFor={`${id}-notes`}>Notes</FieldLabel>
            <Textarea
              id={`${id}-notes`}
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
                clearError("notes");
              }}
              placeholder="Links, context or follow-ups (optional)"
              rows={3}
              className="resize-none"
            />
            {fieldError("notes")}
          </Field>
        </FieldGroup>
      </ResponsiveDialogBody>
      <ResponsiveDialogFooter>
        <ResponsiveDialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </ResponsiveDialogClose>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner />}
          Save changes
        </Button>
      </ResponsiveDialogFooter>
    </form>
  );
}
