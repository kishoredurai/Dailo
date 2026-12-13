"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { ViewTransition } from "react";
import { LOGO_TRANSITION_NAME, LogoMark } from "@/components/logo";
import { SplitText } from "@/components/motion/split-text";

export function AuthBrand() {
  const segment = useSelectedLayoutSegment();
  // The welcome screen shows a large mark of its own, which this one morphs into.
  if (segment === "welcome") return null;

  return (
    <div className="flex items-center gap-3 motion-safe:animate-float">
      <ViewTransition name={LOGO_TRANSITION_NAME} share="logo-morph" default="none">
        <LogoMark className="size-11 rounded-2xl" intro ambient />
      </ViewTransition>
      <SplitText text="Dailo" by="letter" delay={0.35} className="text-2xl font-semibold tracking-tight" />
    </div>
  );
}
