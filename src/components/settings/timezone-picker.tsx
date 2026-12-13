"use client";

import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { canonicalTimeZone } from "@/lib/dates";
import { cn } from "@/lib/utils";

type Zone = { id: string; city: string; region: string; offset: string };

function offsetOf(timeZone: string, now: Date) {
  const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset" })
    .formatToParts(now)
    .find((entry) => entry.type === "timeZoneName");
  return part?.value ?? "";
}

function describe(id: string, now: Date): Zone {
  const parts = id.split("/");
  return {
    id,
    city: parts.at(-1)!.replaceAll("_", " "),
    region: parts.slice(0, -1).join(" / ").replaceAll("_", " "),
    offset: offsetOf(id, now),
  };
}

function listZones(current: string): Zone[] {
  const now = new Date();
  const ids = new Set([current, "UTC"]);
  for (const id of Intl.supportedValuesOf("timeZone")) ids.add(canonicalTimeZone(id) ?? id);
  return [...ids].map((id) => describe(id, now)).sort((a, b) => a.city.localeCompare(b.city));
}

type TimezonePickerProps = {
  id?: string;
  value: string;
  onChange: (timeZone: string) => void;
  disabled?: boolean;
};

export function TimezonePicker({ id, value, onChange, disabled }: TimezonePickerProps) {
  const [open, setOpen] = useState(false);
  // Formatting ~400 offsets is only worth doing once the list is opened.
  const zones = useMemo(() => (open ? listZones(value) : []), [open, value]);
  const selected = describe(value, new Date());

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="w-full justify-between font-normal sm:w-80"
        >
          <span className="truncate">
            {selected.city}
            {selected.region && <span className="text-muted-foreground"> · {selected.region}</span>}
          </span>
          <ChevronsUpDownIcon className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search city or region…" />
          <CommandList>
            <CommandEmpty>No time zone found.</CommandEmpty>
            {zones.map((zone) => (
              <CommandItem
                key={zone.id}
                value={`${zone.id} ${zone.city} ${zone.offset}`}
                onSelect={() => {
                  onChange(zone.id);
                  setOpen(false);
                }}
              >
                <CheckIcon className={cn(zone.id === value ? "opacity-100" : "opacity-0")} />
                <span className="truncate">
                  {zone.city}
                  {zone.region && <span className="text-muted-foreground"> · {zone.region}</span>}
                </span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">{zone.offset}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
