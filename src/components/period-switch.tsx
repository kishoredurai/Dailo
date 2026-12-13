import Link from "next/link";
import { cn } from "@/lib/utils";

type PeriodSwitchProps = { active: "week" | "month"; weekHref: string; monthHref: string };

/** Weekly and Calendar share one tab on phones, where the tab bar has no room for both. */
export function PeriodSwitch({ active, weekHref, monthHref }: PeriodSwitchProps) {
  const options = [
    { value: "week", label: "Week", href: weekHref },
    { value: "month", label: "Month", href: monthHref },
  ] as const;

  return (
    <nav aria-label="Period" className="grid animate-enter grid-cols-2 rounded-xl bg-muted p-1 text-sm font-medium md:hidden">
      {options.map(({ value, label, href }) => (
        <Link
          key={value}
          href={href}
          aria-current={value === active ? "page" : undefined}
          className={cn(
            "rounded-lg py-1.5 text-center transition-colors",
            value === active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
