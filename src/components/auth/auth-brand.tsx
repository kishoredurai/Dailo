"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { ViewTransition } from "react";
import { LOGO_TRANSITION_NAME, LogoMark, Wordmark } from "@/components/logo";

export function AuthBrand() {
  const segment = useSelectedLayoutSegment();
  // The welcome screen shows a large mark of its own, which this one morphs into.
  if (segment === "welcome") return null;

  return (
    <div className="flex items-center gap-3 motion-safe:animate-float">
      <ViewTransition name={LOGO_TRANSITION_NAME} share="logo-morph" default="none">
        <LogoMark className="size-11" intro ambient />
      </ViewTransition>
      <Wordmark className="text-2xl" intro ambient />
    </div>
  );
}
