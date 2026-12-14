"use client";

import { DownloadIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/date-picker";
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogFooter,
} from "@/components/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { formatDateKey, formatDayRange, monthWeekLabel } from "@/lib/dates";
import { saveFile } from "@/lib/download";
import { monthRange, type ReportFormat, reportFilename, reportRequestSchema, weekRange } from "@/lib/reports";

type Period = "week" | "month" | "custom";

type ReportDownloadProps = {
  today: string;
  /** The week and the month offered as ready-made choices. */
  weekStart: string;
  monthStart: string;
  /** Which of the two is picked when the dialog opens. */
  initial: "week" | "month";
};

const FORMATS: { value: ReportFormat; label: string; detail: string }[] = [
  { value: "md", label: "Markdown", detail: "For notes, email and docs" },
  { value: "csv", label: "CSV", detail: "For Excel and Google Sheets" },
];

const optionClass =
  "flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 transition-colors hover:bg-muted/50 has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:ring-3 has-focus-visible:ring-ring/50";

/** Downloads a week, a month or any run of days as Markdown or CSV. */
export function ReportDownload(props: ReportDownloadProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <DownloadIcon />
        Download
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title="Download a report"
        description="Hours, entries, blockers and notes for the days you pick."
      >
        <ReportForm {...props} onDone={() => setOpen(false)} />
      </ResponsiveDialog>
    </>
  );
}

function ReportForm({ today, weekStart, monthStart, initial, onDone }: ReportDownloadProps & { onDone: () => void }) {
  const id = useId();
  const week = weekRange(weekStart);
  const month = monthRange(monthStart);
  const [period, setPeriod] = useState<Period>(initial);
  const [custom, setCustom] = useState(initial === "week" ? week : month);
  const [format, setFormat] = useState<ReportFormat>("md");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const periods: { value: Period; label: string; detail: string }[] = [
    { value: "week", label: monthWeekLabel(weekStart), detail: formatDayRange(week.from, week.to) },
    { value: "month", label: formatDateKey(monthStart, { month: "long", year: "numeric" }), detail: formatDayRange(month.from, month.to) },
    { value: "custom", label: "Custom dates", detail: "Any days, up to a year at a time" },
  ];

  function pickPeriod(value: Period) {
    setPeriod(value);
    setError(null);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const range = period === "week" ? week : period === "month" ? month : custom;
    const parsed = reportRequestSchema.safeParse({ ...range, format });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Pick the days to download.");

    setError(null);
    startTransition(async () => {
      try {
        const response = await fetch(`/api/reports/export?${new URLSearchParams(parsed.data)}`);
        if (!response.ok) {
          const body: { error?: string } | null = await response.json().catch(() => null);
          setError(body?.error ?? "Couldn't download the report. Please try again.");
          return;
        }
        const filename = reportFilename(parsed.data);
        saveFile(await response.blob(), filename);
        toast.success("Report downloaded", { description: filename });
        onDone();
      } catch {
        setError("Couldn't reach Dailo. Check your connection and try again.");
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <ResponsiveDialogBody>
        <FieldGroup>
          <FieldSet>
            <FieldLegend variant="label">Days</FieldLegend>
            <div className="grid gap-2">
              {periods.map((option) => (
                <label key={option.value} className={optionClass}>
                  <input
                    type="radio"
                    name={`${id}-period`}
                    value={option.value}
                    checked={period === option.value}
                    onChange={() => pickPeriod(option.value)}
                    className="size-4 shrink-0 accent-primary"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{option.label}</span>
                    <span className="block text-xs text-muted-foreground">{option.detail}</span>
                  </span>
                </label>
              ))}
            </div>
            {period === "custom" && (
              <div className="grid grid-cols-2 gap-2">
                <Field>
                  <FieldLabel htmlFor={`${id}-from`}>From</FieldLabel>
                  <DatePicker
                    id={`${id}-from`}
                    variant="outline"
                    value={custom.from}
                    today={today}
                    onChange={(from) => {
                      setCustom((current) => ({ from, to: from > current.to ? from : current.to }));
                      setError(null);
                    }}
                    className="w-full justify-start"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-to`}>To</FieldLabel>
                  <DatePicker
                    id={`${id}-to`}
                    variant="outline"
                    value={custom.to}
                    today={today}
                    onChange={(to) => {
                      setCustom((current) => ({ from: to < current.from ? to : current.from, to }));
                      setError(null);
                    }}
                    className="w-full justify-start"
                  />
                </Field>
              </div>
            )}
          </FieldSet>
          <FieldSet>
            <FieldLegend variant="label">Format</FieldLegend>
            <div className="grid grid-cols-2 gap-2">
              {FORMATS.map((option) => (
                <label key={option.value} className={optionClass}>
                  <input
                    type="radio"
                    name={`${id}-format`}
                    value={option.value}
                    checked={format === option.value}
                    onChange={() => setFormat(option.value)}
                    className="size-4 shrink-0 accent-primary"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">
                      {option.label} <span className="font-normal text-muted-foreground">.{option.value}</span>
                    </span>
                    <span className="block text-xs text-muted-foreground">{option.detail}</span>
                  </span>
                </label>
              ))}
            </div>
          </FieldSet>
          {error && <FieldError errors={[{ message: error }]} />}
        </FieldGroup>
      </ResponsiveDialogBody>
      <ResponsiveDialogFooter>
        <ResponsiveDialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </ResponsiveDialogClose>
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner /> : <DownloadIcon />}
          Download
        </Button>
      </ResponsiveDialogFooter>
    </form>
  );
}
