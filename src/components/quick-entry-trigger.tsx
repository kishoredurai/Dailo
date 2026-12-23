"use client";

import { PlusIcon } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useQuickEntry } from "@/components/quick-entry-provider";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";

const subscribeNoop = () => () => {};
const isApplePlatform = () => /Mac|iPhone|iPad/.test(navigator.userAgent);

export function QuickEntryButton() {
  const { openQuickEntry } = useQuickEntry();
  const isApple = useSyncExternalStore(subscribeNoop, isApplePlatform, () => true);

  return (
    <Button variant="outline" size="sm" onClick={() => openQuickEntry()} className="hidden gap-2 md:inline-flex">
      <PlusIcon />
      Log work
      <Kbd className="ml-1">{isApple ? "⌘K" : "Ctrl K"}</Kbd>
    </Button>
  );
}

export function QuickEntryFab() {
  const { openQuickEntry } = useQuickEntry();

  return (
    <button
      type="button"
      onClick={() => openQuickEntry()}
      aria-label="Log work"
      className="-mt-5 flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 transition-[scale,box-shadow] duration-200 hover:shadow-primary/50 motion-safe:hover:scale-105 active:scale-95"
    >
      <PlusIcon className="size-6" />
    </button>
  );
}
