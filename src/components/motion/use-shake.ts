"use client";

import { useAnimate, useReducedMotion } from "motion/react";

/** A ref and a function that shakes the element side to side, like a rejected password. */
export function useShake<T extends Element>() {
  const [scope, animate] = useAnimate<T>();
  const reduceMotion = useReducedMotion();

  function shake() {
    if (reduceMotion || !scope.current) return;
    animate(scope.current, { x: [0, -10, 10, -6, 6, -2, 0] }, { duration: 0.45, ease: "easeInOut" });
  }

  return [scope, shake] as const;
}
