import Link from "next/link";
import { ViewTransition } from "react";
import { cn } from "@/lib/utils";

// An inline path rather than <ZapIcon />, so CSS can animate its stroke.
const BOLT_PATH =
  "M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z";

/**
 * Every mounted mark uses this name, so navigating from the sign-in card to the
 * welcome screen to the app header morphs one mark into the next.
 */
export const LOGO_TRANSITION_NAME = "dailo-logo";

type LogoMarkProps = {
  className?: string;
  /** Pops the mark in and draws the bolt. */
  intro?: boolean;
  /** Keeps a soft pulse and a shine sweeping across the mark. */
  ambient?: boolean;
  /** Jolts the bolt when an ancestor with `group/logo` is hovered. */
  hoverZap?: boolean;
};

export function LogoMark({ className, intro = false, ambient = false, hoverZap = false }: LogoMarkProps) {
  return (
    <span className={cn("relative isolate flex size-8 shrink-0 rounded-xl", className)}>
      {ambient && (
        <span
          aria-hidden
          className="absolute inset-0 -z-10 rounded-[inherit] bg-indigo-500/50 motion-safe:animate-logo-ring motion-reduce:hidden"
        />
      )}
      <span
        className={cn(
          "relative flex size-full items-center justify-center overflow-hidden rounded-[inherit] bg-linear-to-br from-indigo-500 to-violet-600 text-white shadow-md shadow-indigo-500/30",
          intro && "motion-safe:animate-logo-pop",
        )}
      >
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          className={cn("size-[55%]", hoverZap && "motion-safe:group-hover/logo:animate-logo-zap")}
        >
          <path
            d={BOLT_PATH}
            pathLength={1}
            className={cn(intro && "[stroke-dasharray:1] motion-safe:animate-logo-draw")}
          />
        </svg>
        {ambient && (
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 w-1/2 bg-linear-to-r from-transparent via-white/45 to-transparent motion-safe:animate-logo-shine motion-reduce:hidden"
          />
        )}
      </span>
    </span>
  );
}

export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn("group/logo flex items-center gap-2 font-semibold tracking-tight", className)}>
      <ViewTransition name={LOGO_TRANSITION_NAME} share="logo-morph" default="none">
        <LogoMark hoverZap />
      </ViewTransition>
      <span className="text-base">Dailo</span>
    </Link>
  );
}
