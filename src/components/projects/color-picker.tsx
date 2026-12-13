"use client";

import { CheckIcon, PipetteIcon } from "lucide-react";
import { useId } from "react";
import { PROJECT_COLORS } from "@/lib/projects";
import { cn } from "@/lib/utils";

const swatchClass =
  "flex size-8 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-background transition-transform peer-checked:ring-2 peer-focus-visible:ring-2 peer-focus-visible:ring-ring hover:scale-110";

export function ColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const name = useId();
  const isCustom = !PROJECT_COLORS.some((color) => color.hex === value);

  return (
    <div className="flex flex-wrap gap-2.5">
      {PROJECT_COLORS.map(({ name: label, hex }) => (
        <label key={hex} className="relative cursor-pointer">
          <input
            type="radio"
            name={name}
            value={hex}
            checked={value === hex}
            onChange={() => onChange(hex)}
            aria-label={label}
            className="peer sr-only"
          />
          <span className={swatchClass} style={{ backgroundColor: hex, color: hex }}>
            {value === hex && <CheckIcon className="size-4 text-white" strokeWidth={3} />}
          </span>
        </label>
      ))}
      <label className="relative cursor-pointer" title="Custom color">
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label="Custom color"
          className="peer sr-only"
        />
        <span
          className={cn(swatchClass, isCustom && "ring-2")}
          style={
            isCustom
              ? { backgroundColor: value, color: value }
              : { backgroundImage: "conic-gradient(#f43f5e, #f59e0b, #84cc16, #06b6d4, #6366f1, #d946ef, #f43f5e)" }
          }
        >
          {isCustom ? <CheckIcon className="size-4" strokeWidth={3} /> : <PipetteIcon className="size-3.5 drop-shadow" />}
        </span>
      </label>
    </div>
  );
}
