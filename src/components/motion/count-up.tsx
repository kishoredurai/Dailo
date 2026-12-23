"use client";

import { animate, useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { formatDuration } from "@/lib/duration";

const FORMATS = {
  count: (n: number) => String(Math.round(n)),
  /** Counts in tenths of an hour and lands on the exact figure. */
  duration: (minutes: number, target: number) =>
    formatDuration(minutes === target ? target : Math.round(minutes / 6) * 6),
};

type CountUpProps = { value: number; format?: keyof typeof FORMATS };

/**
 * A number that counts up from zero when it appears, and from where it was when it changes. The server renders the
 * final figure, screen readers only ever get the final figure, and with reduced motion it doesn't count at all.
 * It drops to zero as the page loads, so it belongs inside content that fades in once the page is interactive.
 */
export function CountUp({ value, format = "count" }: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const reduceMotion = useReducedMotion();
  // React never re-renders this text, so it can't fight the animation over it.
  const [initialText] = useState(() => FORMATS[format](value, value));

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const print = (n: number) => {
      node.textContent = FORMATS[format](n, value);
    };
    if (reduceMotion || shown.current === value) {
      shown.current = value;
      print(value);
      return;
    }
    print(shown.current);
    const controls = animate(shown.current, value, {
      duration: 0.9,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (n) => {
        shown.current = n;
        print(n);
      },
    });
    return () => controls.stop();
  }, [value, format, reduceMotion]);

  return (
    <>
      <span ref={ref} aria-hidden>
        {initialText}
      </span>
      <span className="sr-only">{FORMATS[format](value, value)}</span>
    </>
  );
}
