"use client";

import {
  CalendarDaysIcon,
  CalendarIcon,
  CalendarRangeIcon,
  FolderKanbanIcon,
  type LucideIcon,
  SettingsIcon,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { QuickEntryFab } from "@/components/quick-entry-trigger";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; icon: LucideIcon };

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Today", icon: CalendarDaysIcon },
  { href: "/weekly", label: "Weekly", icon: CalendarRangeIcon },
  { href: "/calendar", label: "Calendar", icon: CalendarIcon },
  { href: "/projects", label: "Projects", icon: FolderKanbanIcon },
  { href: "/settings", label: "Settings", icon: SettingsIcon },
];

/** The phone tab bar fits four tabs around Log work, so Calendar is reached from Weekly's Week/Month switch. */
const MOBILE_NAV_ITEMS = NAV_ITEMS.filter((item) => item.href !== "/calendar");

const spring = { type: "spring", bounce: 0.18, duration: 0.5 } as const;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

function isMobileActive(pathname: string, href: string) {
  return isActive(pathname, href) || (href === "/weekly" && isActive(pathname, "/calendar"));
}

export function DesktopNav() {
  const pathname = usePathname();

  return (
    <nav className="hidden items-center gap-1 md:flex">
      {NAV_ITEMS.map(({ href, label }) => {
        const active = isActive(pathname, href);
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
  const middle = Math.ceil(MOBILE_NAV_ITEMS.length / 2);

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg md:hidden">
      <div className="mx-auto grid max-w-md grid-cols-[1fr_auto_1fr] items-center gap-2 px-2">
        <div className="flex">
          {MOBILE_NAV_ITEMS.slice(0, middle).map((item) => (
            <MobileNavLink key={item.href} item={item} active={isMobileActive(pathname, item.href)} />
          ))}
        </div>
        <QuickEntryFab />
        <div className="flex">
          {MOBILE_NAV_ITEMS.slice(middle).map((item) => (
            <MobileNavLink key={item.href} item={item} active={isMobileActive(pathname, item.href)} />
          ))}
        </div>
      </div>
    </nav>
  );
}

function MobileNavLink({ item: { href, label, icon: Icon }, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      href={href}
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
