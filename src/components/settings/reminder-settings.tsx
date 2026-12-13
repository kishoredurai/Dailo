"use client";

import { AlertTriangleIcon, CheckIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { TimezonePicker } from "@/components/settings/timezone-picker";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { updateReminderSettings } from "@/lib/actions/settings";
import type { ReminderSettingsInput } from "@/lib/reminders";

type ReminderSettingsProps = ReminderSettingsInput & {
  lastReminderSentAt: string | null;
  hasChannels: boolean;
};

const formatSentAt = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(
    new Date(iso),
  );

export function ReminderSettings({ lastReminderSentAt, hasChannels, ...initial }: ReminderSettingsProps) {
  const id = useId();
  const [values, setValues] = useState(initial);
  const [status, setStatus] = useState<"idle" | "saved">("idle");
  const [pending, startTransition] = useTransition();
  const timeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timeTimer.current);
      clearTimeout(savedTimer.current);
    },
    [],
  );

  function save(next: ReminderSettingsInput, previous: ReminderSettingsInput) {
    startTransition(async () => {
      const result = await updateReminderSettings(next);
      if (!result.ok) {
        setValues(previous);
        toast.error(result.error);
        return;
      }
      setStatus("saved");
      clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setStatus("idle"), 2000);
    });
  }

  function update(patch: Partial<ReminderSettingsInput>, { debounce = false } = {}) {
    const previous = values;
    const next = { ...values, ...patch };
    setValues(next);
    clearTimeout(timeTimer.current);
    if (debounce) timeTimer.current = setTimeout(() => save(next, previous), 600);
    else save(next, previous);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Daily reminder</CardTitle>
        <CardDescription>A nudge on days you haven&apos;t logged any work. To-do items don&apos;t count as logged.</CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <Field orientation="horizontal">
            <FieldContent>
              <FieldLabel htmlFor={`${id}-enabled`}>Remind me</FieldLabel>
              <FieldDescription>Skipped automatically once something is logged for the day.</FieldDescription>
            </FieldContent>
            <Switch
              id={`${id}-enabled`}
              checked={values.reminderEnabled}
              onCheckedChange={(reminderEnabled) => update({ reminderEnabled })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
            <Field>
              <FieldLabel htmlFor={`${id}-time`}>At</FieldLabel>
              <Input
                id={`${id}-time`}
                type="time"
                required
                value={values.reminderTime}
                disabled={!values.reminderEnabled}
                onChange={(event) => event.target.value && update({ reminderTime: event.target.value }, { debounce: true })}
                className="w-32"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-timezone`}>Time zone</FieldLabel>
              <TimezonePicker id={`${id}-timezone`} value={values.timezone} onChange={(timezone) => update({ timezone })} />
              <FieldDescription>Also decides when your day starts in Today and Weekly.</FieldDescription>
            </Field>
          </div>
        </FieldGroup>
      </CardContent>
      <CardFooter className="min-h-12 justify-between gap-3 text-xs text-muted-foreground">
        {values.reminderEnabled && !hasChannels ? (
          <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
            <AlertTriangleIcon className="size-3.5 shrink-0" />
            Turn on notifications or a channel below so reminders can reach you.
          </span>
        ) : (
          <span>
            {lastReminderSentAt ? `Last reminder: ${formatSentAt(lastReminderSentAt, values.timezone)}` : "No reminders sent yet."}
          </span>
        )}
        <AnimatePresence mode="wait" initial={false}>
          {pending ? (
            <motion.span key="saving" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5">
              <Spinner className="size-3.5" /> Saving
            </motion.span>
          ) : status === "saved" ? (
            <motion.span key="saved" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
              <CheckIcon className="size-3.5" /> Saved
            </motion.span>
          ) : null}
        </AnimatePresence>
      </CardFooter>
    </Card>
  );
}
