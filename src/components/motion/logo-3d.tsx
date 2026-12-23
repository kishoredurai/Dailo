"use client";

import { useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/logo";
import type { LogoScene } from "@/components/motion/logo-3d-scene";
import { cn } from "@/lib/utils";

/** The stage reaches past each edge of the mark by a third of its size, so the mark covers 3/5 of it. */
const MARK_FRACTION = 3 / 5;
const DRAWING = ["logo-draw", "logo-draw-wave"];
const DRAWING_AND_LANDING = [...DRAWING, "logo-land"];

/** Resolves when the flat mark's intro animations with these names are over, or at once without an intro. */
function introDone(root: Element, names: string[]) {
  const intro = root
    .getAnimations({ subtree: true })
    .filter((animation) => animation instanceof CSSAnimation && names.includes(animation.animationName));
  return Promise.all(intro.map((animation) => animation.finished)).then(
    () => {},
    () => {},
  );
}

type Logo3DProps = {
  className?: string;
  /** Draws the flat mark in first, as on LogoMark; the 3D mark takes over once it's drawn. */
  intro?: boolean;
  /** Keeps a soft glow behind the mark. */
  ambient?: boolean;
  /**
   * Normally the 3D mark sways and leans toward the mouse for as long as it's shown. Given this, it makes one
   * full turn instead: `finale` gets the turn to start, and returns false if it's too late, so the flat mark stays.
   */
  finale?: (turn: () => Promise<void>) => boolean;
};

/**
 * The logo in 3D, as glossy tubes in the brand's colors. The flat mark renders first and stays wherever
 * WebGL or the 3D code isn't available; three.js only downloads once the page is interactive.
 */
export function Logo3D({ className, intro = false, ambient = false, finale }: Logo3DProps) {
  const root = useRef<HTMLSpanElement>(null);
  const stage = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // With less motion the welcome screen moves straight on, so there's no time for a turn.
    if (finale && reduceMotion) return;
    let scene: LogoScene | null = null;
    let cancelled = false;

    import("@/components/motion/logo-3d-scene")
      .then(async ({ createLogoScene }) => {
        if (cancelled || !root.current || !stage.current) return;
        scene = createLogoScene(stage.current, { markFraction: MARK_FRACTION, onContextLost: () => setShown(false) });
        if (!scene) return;
        await Promise.all([scene.ready, introDone(root.current, finale ? DRAWING : DRAWING_AND_LANDING)]);
        if (cancelled) return;
        if (reduceMotion) scene.still();
        else if (!finale) scene.idle();
        else if (!finale(scene.finale)) {
          scene.dispose();
          scene = null;
          return;
        }
        setShown(true);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      scene?.dispose();
    };
  }, [finale]);

  return (
    <span ref={root} className={cn("relative isolate inline-flex shrink-0", className)}>
      <LogoMark
        className={cn("size-full [&>svg]:transition-opacity [&>svg]:duration-300", shown && "[&>svg]:opacity-0")}
        intro={intro}
        ambient={ambient}
      />
      <span
        ref={stage}
        aria-hidden
        className={cn(
          "pointer-events-none absolute -inset-1/3 opacity-0 transition-opacity duration-300",
          shown && "opacity-100",
        )}
      />
    </span>
  );
}
