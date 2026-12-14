import Link from "next/link";
import { type CSSProperties, useId, ViewTransition } from "react";
import {
  FOLD,
  FRAME_PATH,
  FRAME_PIECES,
  FRAME_WIDTH,
  GAP,
  LEG_BASE_PATH,
  LOGO_VIEWBOX,
  type LogoPaint,
  WAVE_CUT_PATH,
  WAVE_PAINT,
  WAVE_PATH,
  WAVE_WIDTH,
} from "@/components/logo-art";
import { cn } from "@/lib/utils";

/**
 * Every mounted mark uses this name, so navigating from the sign-in card to the
 * welcome screen to the app header morphs one mark into the next.
 */
export const LOGO_TRANSITION_NAME = "dailo-logo";

type LogoMarkProps = {
  className?: string;
  /** Draws the D and then the wave, and bounces when the check lands. */
  intro?: boolean;
  /** Keeps a soft glow behind the mark and sends a glint up the wave every few seconds. */
  ambient?: boolean;
  /** Sends a glint up the wave when an ancestor with `group/logo` is hovered. */
  hoverGlint?: boolean;
};

function Gradient({ id, paint }: { id: string; paint: LogoPaint }) {
  return (
    <linearGradient
      id={id}
      gradientUnits="userSpaceOnUse"
      x1={paint.from[0]}
      y1={paint.from[1]}
      x2={paint.to[0]}
      y2={paint.to[1]}
    >
      {paint.stops.map(([offset, color, opacity]) => (
        <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
      ))}
    </linearGradient>
  );
}

/** Masks span the whole mark, wave caps included, rather than each masked element's own box. */
const MASK_BOX = { maskUnits: "userSpaceOnUse", x: -10, y: -10, width: 120, height: 120 } as const;

export function LogoMark({ className, intro = false, ambient = false, hoverGlint = false }: LogoMarkProps) {
  // The header mark and a sign-in mark can be on the page together during a morph.
  const id = useId().replace(/[^\w-]/g, "");
  const url = (name: string) => `url(#${id}-${name})`;

  return (
    <span className={cn("relative isolate inline-flex size-8 shrink-0", className)}>
      {ambient && (
        <span
          aria-hidden
          className="absolute -inset-1/3 -z-10 rounded-full bg-radial from-transparent from-30% via-logo-cyan/25 via-50% to-transparent to-70% motion-safe:animate-logo-glow motion-reduce:hidden"
        />
      )}
      <svg
        viewBox={LOGO_VIEWBOX}
        aria-hidden
        className={cn("block size-full overflow-visible", intro && "motion-safe:animate-logo-land")}
      >
        <defs>
          {FRAME_PIECES.map((piece, i) => (
            <Gradient key={i} id={`${id}-frame-${i}`} paint={piece.paint} />
          ))}
          <Gradient id={`${id}-fold`} paint={FOLD.paint} />
          <clipPath id={`${id}-fold-clip`}>
            <circle {...FOLD.clip} />
          </clipPath>
          <Gradient id={`${id}-wave`} paint={WAVE_PAINT} />
          <mask id={`${id}-cut`} {...MASK_BOX}>
            <rect x={-10} y={-10} width={120} height={120} fill="#fff" />
            <path d={WAVE_CUT_PATH} fill="none" stroke="#000" strokeWidth={WAVE_WIDTH + 2 * GAP} />
          </mask>
          {intro && (
            <>
              <mask id={`${id}-draw-frame`} {...MASK_BOX}>
                <path
                  d={FRAME_PATH}
                  fill="none"
                  stroke="#fff"
                  strokeWidth={FRAME_WIDTH + 2}
                  pathLength={1}
                  className="[stroke-dasharray:1_2] motion-safe:animate-logo-draw"
                />
              </mask>
              <mask id={`${id}-draw-wave`} {...MASK_BOX}>
                <path
                  d={WAVE_PATH}
                  fill="none"
                  stroke="#fff"
                  strokeWidth={FRAME_WIDTH + 2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pathLength={1}
                  className="[stroke-dasharray:1_2] motion-safe:animate-logo-draw-wave"
                />
              </mask>
            </>
          )}
        </defs>
        <g mask={url("cut")}>
          <g mask={intro ? url("draw-frame") : undefined} fill="none" strokeWidth={FRAME_WIDTH}>
            {FRAME_PIECES.map((piece, i) => (
              <path key={i} d={piece.d} stroke={url(`frame-${i}`)} />
            ))}
            <path d={FOLD.d} stroke={url("fold")} clipPath={url("fold-clip")} />
          </g>
        </g>
        <g mask={intro ? url("draw-wave") : undefined}>
          <path d={LEG_BASE_PATH} fill={url("wave")} />
          <path
            d={WAVE_PATH}
            fill="none"
            stroke={url("wave")}
            strokeWidth={WAVE_WIDTH}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
        {(ambient || hoverGlint) && (
          <path
            d={WAVE_PATH}
            fill="none"
            stroke="#fff"
            strokeWidth={WAVE_WIDTH / 2}
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            className={cn(
              "opacity-0 [stroke-dasharray:0.12_2] [stroke-dashoffset:0.2]",
              ambient && "motion-safe:animate-logo-glint",
              hoverGlint && "motion-safe:group-hover/logo:animate-logo-glint-once",
            )}
          />
        )}
      </svg>
    </span>
  );
}

const WORDMARK = "Dailo";

type WordmarkProps = {
  className?: string;
  /** Raises the letters in as the mark's wave sweeps toward them. Pair with an `intro` mark. */
  intro?: boolean;
  /** Runs a shine across the letters each time the mark's glint leaves the check. Pair with an `ambient` mark. */
  ambient?: boolean;
  /** Runs the shine once, after the mark's glint, when an ancestor with `group/logo` is hovered. */
  hoverShine?: boolean;
};

/** The name in the logo's colors. Screen readers get the plain word. */
export function Wordmark({ className, intro = false, ambient = false, hoverShine = false }: WordmarkProps) {
  const letters = Array.from(WORDMARK);
  return (
    <span className={cn("font-semibold tracking-tight", className)}>
      <span className="sr-only">{WORDMARK}</span>
      <span aria-hidden style={{ "--letters": letters.length } as CSSProperties}>
        {letters.map((letter, i) => (
          <span
            key={i}
            data-letter={letter}
            style={{ "--letter": i } as CSSProperties}
            className={cn(
              "wordmark-letter",
              intro && "motion-safe:animate-wordmark-in",
              ambient && "motion-safe:animate-wordmark-shine",
              hoverShine && "motion-safe:group-hover/logo:animate-wordmark-shine-once",
            )}
          >
            {letter}
          </span>
        ))}
      </span>
    </span>
  );
}

export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn("group/logo flex items-center gap-2", className)}>
      <ViewTransition name={LOGO_TRANSITION_NAME} share="logo-morph" default="none">
        <LogoMark hoverGlint />
      </ViewTransition>
      <Wordmark className="text-base" hoverShine />
    </Link>
  );
}
