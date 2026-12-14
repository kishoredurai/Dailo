"use client";

import { CalendarDaysIcon, ChartColumnIcon, FolderKanbanIcon, type LucideIcon, SettingsIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { QuickEntryFab } from "@/components/quick-entry-trigger";
import { cn } from "@/lib/utils";

/** `sections` are the paths the tab stays highlighted on; the first is where it leads. */
type NavItem = { sections: string[]; label: string; icon: LucideIcon };

const NAV_ITEMS: NavItem[] = [
  { sections: ["/"], label: "Today", icon: CalendarDaysIcon },
  { sections: ["/weekly", "/calendar"], label: "Reports", icon: ChartColumnIcon },
  { sections: ["/projects"], label: "Projects", icon: FolderKanbanIcon },
  { sections: ["/settings"], label: "Settings", icon: SettingsIcon },
];

const spring = { type: "spring", bounce: 0.18, duration: 0.5 } as const;

function isActive(pathname: string, { sections }: NavItem) {
  return sections.some((href) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`),
  );
}

export function DesktopNav() {
  const pathname = usePathname();

  return (
    <nav className="hidden items-center gap-1 md:flex">
      {NAV_ITEMS.map((item) => {
        const { sections, label } = item;
        const href = sections[0];
        const active = isActive(pathname, item);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative isolate rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {active && (
              <motion.span layoutId="desktop-nav-pill" className="absolute inset-0 -z-10 rounded-lg bg-muted" transition={spring} />
            )}
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileNav() {
  const pathname = usePathname();
  const middle = Math.ceil(NAV_ITEMS.length / 2);

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg md:hidden">
      <div className="mx-auto grid max-w-md grid-cols-[1fr_auto_1fr] items-center gap-2 px-2">
        <div className="flex">
          {NAV_ITEMS.slice(0, middle).map((item) => (
            <MobileNavLink key={item.label} item={item} active={isActive(pathname, item)} />
          ))}
        </div>
        <QuickEntryFab />
        <div className="flex">
          {NAV_ITEMS.slice(middle).map((item) => (
            <MobileNavLink key={item.label} item={item} active={isActive(pathname, item)} />
          ))}
        </div>
      </div>
    </nav>
  );
}

function MobileNavLink({ item: { sections, label, icon: Icon }, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      href={sections[0]}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors",
        active ? "text-primary" : "text-muted-foreground",
      )}
    >
      {active && (
        <motion.span
          layoutId="mobile-nav-indicator"
          className="absolute top-0 h-0.5 w-10 rounded-full bg-primary"
          transition={spring}
        />
      )}
      <Icon className="size-5" />
      {label}
    </Link>
  );
}
