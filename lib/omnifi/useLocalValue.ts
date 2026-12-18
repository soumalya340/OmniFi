"use client";

import { useCallback, useSyncExternalStore } from "react";

const CHANGED = "omnifi-local-value";

/**
 * A string kept in localStorage. The server and the first client render both see `fallback`, so a saved
 * choice never causes a hydration mismatch; it applies right after.
 */
export function useLocalValue(key: string, fallback: string): [string, (value: string) => void] {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const handler = (event: Event) => {
        if (!(event instanceof StorageEvent) || event.key === key) onChange();
      };
      window.addEventListener("storage", handler);
      window.addEventListener(CHANGED, handler);
      return () => {
        window.removeEventListener("storage", handler);
        window.removeEventListener(CHANGED, handler);
      };
    },
    [key],
  );
  const value = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key) ?? fallback;
      } catch {
        return fallback;
      }
    },
    () => fallback,
  );
  const set = useCallback(
    (next: string) => {
      try {
        localStorage.setItem(key, next);
      } catch {}
      window.dispatchEvent(new Event(CHANGED));
    },
    [key],
  );
  return [value, set];
}
