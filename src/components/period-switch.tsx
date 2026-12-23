import Link from "next/link";
import { cn } from "@/lib/utils";

type PeriodSwitchProps = {
  active: "week" | "month";
  weekHref: string;
  monthHref: string;
  /** Actions for the report, at the other end of the row. */
  children?: React.ReactNode;
};

/** Switches Reports between its Week and Month views. */
export function PeriodSwitch({ active, weekHref, monthHref, children }: PeriodSwitchProps) {
  const options = [
    { value: "week", label: "Week", href: weekHref },
    { value: "month", label: "Month", href: monthHref },
  ] as const;

  return (
    <div className="flex animate-enter items-center gap-2">
      <nav aria-label="Report period" className="grid flex-1 grid-cols-2 rounded-xl bg-muted p-1 text-sm font-medium sm:w-56 sm:flex-none">
        {options.map(({ value, label, href }) => (
          <Link
            key={value}
            href={href}
            aria-current={value === active ? "page" : undefined}
            className={cn(
              "rounded-lg py-1.5 text-center transition-colors",
              value === active
                ? "bg-background text-foreground shadow-sm dark:bg-primary/15 dark:ring-1 dark:ring-primary/25"
                : "text-muted-foreground hover:bg-background/50 hover:text-foreground",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
      {children && <div className="ml-auto flex shrink-0 items-center gap-1">{children}</div>}
    </div>
  );
}
