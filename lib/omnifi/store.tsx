"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { LS_SIDE } from "./constants";

// Interface state shared by the shell and the pages: the sidebar, the keyboard help and the toast.
// Everything else (trade inputs, paper calls, the watchlist, prices) lives with the feature that owns it.
export type OmniState = {
  collapsed: boolean;
  helpOpen: boolean;
  toast: string;
};

const INITIAL: OmniState = { collapsed: false, helpOpen: false, toast: "" };
const listeners = new Set<() => void>();
let state: OmniState = INITIAL;
let toastTimer: number | null = null;

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setState(updater: (prev: OmniState) => OmniState) {
  const next = updater(state);
  if (next === state) return;
  state = next;
  emit();
}

type Ctx = {
  s: OmniState;
  toast: (m: string) => void;
  setHelp: (on: boolean) => void;
  toggleCollapsed: () => void;
};

const OmniCtx = createContext<Ctx | null>(null);

export function OmniFiProvider({ children }: { children: ReactNode }) {
  const s = useSyncExternalStore(subscribe, () => state, () => INITIAL);

  // The saved sidebar state applies right after hydration, so the first paint matches the server.
  useEffect(() => {
    try {
      if (localStorage.getItem(LS_SIDE) === "1") setState((prev) => ({ ...prev, collapsed: true }));
    } catch {}
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("o-collapsed", s.collapsed);
  }, [s.collapsed]);

  const toast = useCallback((m: string) => {
    setState((prev) => ({ ...prev, toast: m }));
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => setState((prev) => ({ ...prev, toast: "" })), 1800);
  }, []);

  const setHelp = useCallback((on: boolean) => setState((prev) => ({ ...prev, helpOpen: on })), []);

  const toggleCollapsed = useCallback(() => {
    setState((prev) => {
      const collapsed = !prev.collapsed;
      try {
        localStorage.setItem(LS_SIDE, collapsed ? "1" : "0");
      } catch {}
      return { ...prev, collapsed };
    });
  }, []);

  const value = useMemo(() => ({ s, toast, setHelp, toggleCollapsed }), [s, toast, setHelp, toggleCollapsed]);
  return <OmniCtx.Provider value={value}>{children}</OmniCtx.Provider>;
}

export function useOmni() {
  const ctx = useContext(OmniCtx);
  if (!ctx) throw new Error("useOmni must be used inside OmniFiProvider");
  return ctx;
}
