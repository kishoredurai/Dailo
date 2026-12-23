"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { ViewTransition } from "react";
import { LOGO_TRANSITION_NAME, Wordmark } from "@/components/logo";
import { Logo3D } from "@/components/motion/logo-3d";

export function AuthBrand() {
  const segment = useSelectedLayoutSegment();
  // The welcome screen shows a large mark of its own, which this one morphs into.
  if (segment === "welcome") return null;

  return (
    <div className="flex flex-col items-center gap-3 motion-safe:animate-float">
      <ViewTransition name={LOGO_TRANSITION_NAME} share="logo-morph" default="none">
        <Logo3D className="size-24" intro ambient />
      </ViewTransition>
      <Wordmark className="text-2xl" intro ambient />
    </div>
  );
}
