"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export function InfoButton({ text, label, children }: { text?: string; label: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btn.current?.contains(t) || pop.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [open]);

  return (
    <span className="t-info">
      <button
        ref={btn}
        className="t-info-btn"
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        i
      </button>
      <div ref={pop} className={`t-info-pop${open ? " on" : ""}`}>
        {children ?? text}
      </div>
    </span>
  );
}
