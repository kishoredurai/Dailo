"use client";

import { motion, type HTMLMotionProps } from "motion/react";

export const easeOutExpo = [0.16, 1, 0.3, 1] as const;

type FadeInProps = HTMLMotionProps<"div"> & {
  delay?: number;
  /** Vertical offset in px the content slides up from. */
  y?: number;
};

export function FadeIn({ delay = 0, y = 8, transition, ...props }: FadeInProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: easeOutExpo, delay, ...transition }}
      {...props}
    />
  );
}
