"use client";

import { MotionConfig } from "motion/react";
import { ThemeSync } from "@/components/theme";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider delayDuration={300}>
        <ThemeSync />
        {children}
        <Toaster position="bottom-center" />
      </TooltipProvider>
    </MotionConfig>
  );
}
