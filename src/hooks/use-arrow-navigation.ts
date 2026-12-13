"use client";

import { useEffect, useRef } from "react";

const IGNORE_IN = "input, textarea, select, [contenteditable='true'], [role='dialog'], [role='menu'], [role='listbox']";

type Handlers = { previous: () => void; next: () => void; today: () => void };

/** ← and → step through periods and T jumps back to the current one, unless the user is typing. */
export function useArrowNavigation(handlers: Handlers) {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest(IGNORE_IN)) return;
      const { previous, next, today } = handlersRef.current;
      const actions: Partial<Record<string, () => void>> = { ArrowLeft: previous, ArrowRight: next, t: today };
      const action = actions[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
