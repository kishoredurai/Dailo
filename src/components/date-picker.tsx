"use client";

import { CalendarIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { addDays, relativeDayLabel } from "@/lib/dates";
import { cn } from "@/lib/utils";

function keyToLocalDate(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function localDateToKey(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

type DatePickerProps = {
  value: string;
  today: string;
  onChange: (date: string) => void;
  id?: string;
  variant?: "ghost" | "outline";
  className?: string;
};

/** Picks a YYYY-MM-DD day key, with Today and Yesterday shortcuts. */
export function DatePicker({ value, today, onChange, id, variant = "ghost", className }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const pick = (date: string) => {
    onChange(date);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant={variant}
          size={variant === "ghost" ? "sm" : "default"}
          className={cn("gap-1.5", variant === "ghost" && "text-xs", className)}
        >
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
