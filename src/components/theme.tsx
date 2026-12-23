"use client";

import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { THEME_STORAGE_KEY, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const DARK_QUERY = "(prefers-color-scheme: dark)";
const listeners = new Set<() => void>();

function readTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

function resolveTheme(theme: Theme): "light" | "dark" {
  if (theme !== "system") return theme;
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

function applyTheme(theme: Theme) {
  const resolved = resolveTheme(theme);
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved;
}

/** Switches colors in one go, instead of every hover transition on the page fading to its new color on its own. */
function withoutTransitions(change: () => void) {
  const root = document.documentElement;
  root.classList.add("theme-switching");
  change();
  window.getComputedStyle(document.body);
  setTimeout(() => root.classList.remove("theme-switching"), 1);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const media = window.matchMedia(DARK_QUERY);
  const onSystemChange = () => {
    withoutTransitions(() => applyTheme(readTheme()));
    listener();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY) onSystemChange();
  };
  media.addEventListener("change", onSystemChange);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    media.removeEventListener("change", onSystemChange);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Stores and applies a theme. Given the point the switch came from, a change between light and dark grows over the
 * screen as a circle from that point.
 */
export function setTheme(theme: Theme, from?: { x: number; y: number }) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {}
  const change = () => {
    applyTheme(theme);
    listeners.forEach((listener) => listener());
  };
  const root = document.documentElement;
  const flips = root.classList.contains("dark") !== (resolveTheme(theme) === "dark");
  if (
    !from ||
    !flips ||
    !("startViewTransition" in document) ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    withoutTransitions(change);
    return;
  }

  root.classList.add("theme-sweep");
  const transition = document.startViewTransition(() => withoutTransitions(change));
  transition.ready
    .then(() => {
      const radius = Math.hypot(
        Math.max(from.x, window.innerWidth - from.x),
        Math.max(from.y, window.innerHeight - from.y),
      );
      root.animate(
        { clipPath: [`circle(0px at ${from.x}px ${from.y}px)`, `circle(${radius}px at ${from.x}px ${from.y}px)`] },
        { duration: 700, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(root)" },
      );
    })
    .catch(() => {});
  transition.finished.finally(() => root.classList.remove("theme-sweep"));
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => "system" as Theme);
  const resolvedTheme = useSyncExternalStore(
    subscribe,
    () => resolveTheme(readTheme()),
    () => "light" as const,
  );
  return { theme, resolvedTheme, setTheme };
}

/** Re-applies the stored theme after React's dev-mode remount resets <html>. */
export function ThemeSync() {
  useLayoutEffect(() => {
    applyTheme(readTheme());
  }, []);
  return null;
}

const SWATCHES: Record<Theme, string> = {
  light: "bg-white",
  dark: "bg-[#090e1a]",
  system: "bg-[linear-gradient(135deg,white_50%,#090e1a_50%)]",
};

function ThemeSwatch({ theme }: { theme: Theme }) {
  return (
    <span
      aria-hidden
      className={cn(
        "ml-auto flex size-4 items-center justify-center rounded-[5px] ring-1 ring-foreground/15",
        SWATCHES[theme],
      )}
    >
      <span className="size-1.5 rounded-full bg-primary" />
    </span>
  );
}

export function ThemeToggle() {
  const { theme } = useTheme();
  const trigger = useRef<HTMLButtonElement>(null);

  function choose(value: string) {
    const box = trigger.current?.getBoundingClientRect();
    setTheme(value as Theme, box && { x: box.left + box.width / 2, y: box.top + box.height / 2 });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={trigger} variant="ghost" size="icon" aria-label="Change theme">
          {/* Both icons are drawn and the theme class picks one, so the swap animates and never waits on React. */}
          <span className="relative size-4 transition-[rotate] duration-500 ease-out-expo motion-safe:group-hover/button:rotate-45 motion-safe:dark:group-hover/button:-rotate-12">
            <SunIcon
              data-theme-icon
              className="absolute inset-0 size-4 transition-[scale,rotate,opacity] duration-500 ease-out-expo motion-reduce:transition-none dark:scale-0 dark:-rotate-90 dark:opacity-0"
            />
            <MoonIcon
              data-theme-icon
              className="absolute inset-0 size-4 scale-0 rotate-90 opacity-0 transition-[scale,rotate,opacity] duration-500 ease-out-expo motion-reduce:transition-none dark:scale-100 dark:rotate-0 dark:opacity-100"
            />
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuRadioGroup value={theme} onValueChange={choose}>
          <DropdownMenuRadioItem value="light">
            <SunIcon /> Light
            <ThemeSwatch theme="light" />
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <MoonIcon /> Dark
            <ThemeSwatch theme="dark" />
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">
            <MonitorIcon /> System
            <ThemeSwatch theme="system" />
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
