"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useOmni } from "@/lib/omnifi/store";
import { useNetwork } from "@/lib/omnifi/useNetwork";
import { shortAddress, useSession } from "@/lib/omnifi/wallet";

const WALLET_GLYPH = (
  <svg className="o-wico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H18a2 2 0 0 1 2 2v1" />
    <path d="M3 7.5V17a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H5.5A2.5 2.5 0 0 1 3 7.5z" />
    <path d="M16.5 13.5h.01" />
  </svg>
);

/**
 * `home`: the link in the landing page's top bar. It goes to the connect screen, or into the app once signed in.
 * `app`: the chip in the sticky top bar of every tool. It opens the account menu.
 */
export function WalletMenu({ variant = "app" }: { variant?: "app" | "home" }) {
  const router = useRouter();
  const { toast } = useOmni();
  const { ready, session, signOut } = useSession();
  const [open, setOpen] = useState(false);
  // The network is only read while the menu is open.
  const network = useNetwork(open && variant === "app");
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const chip = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !chip.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  if (variant === "home") {
    return (
      <Link
        className="o-topconnect"
        data-connected={session ? "1" : "0"}
        href={session ? "/perp-planner" : "/connect"}
        title={session ? "Open OmniFi" : "Connect a wallet"}
      >
        {session ? shortAddress(session.address) : "Connect wallet"}
      </Link>
    );
  }

  const toggle = () => {
    if (!session) {
      router.push("/connect");
      return;
    }
    const r = chip.current?.getBoundingClientRect();
    if (r) setPos({ left: Math.max(8, Math.min(r.right - 220, window.innerWidth - 232)), top: r.bottom + 8 });
    setOpen((v) => !v);
  };

  const copy = async () => {
    if (!session) return;
    setOpen(false);
    try {
      await navigator.clipboard.writeText(session.address);
      toast("Address copied");
    } catch {
      toast(session.address);
    }
  };

  const disconnect = async () => {
    setOpen(false);
    await signOut();
    toast("Wallet disconnected");
    router.push("/connect");
  };

  return (
    <div className="o-topright">
      <button
        ref={chip}
        type="button"
        className="o-chip"
        id="top-acct"
        data-connected={session ? "1" : "0"}
        aria-haspopup={session ? "menu" : undefined}
        aria-expanded={session ? open : undefined}
        onClick={toggle}
      >
        {WALLET_GLYPH}
        <span id="top-acct-label">{session ? shortAddress(session.address) : ready ? "Connect" : "Wallet"}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && session ? (
        <div ref={menu} className="o-acct on" role="menu" style={{ left: pos.left, top: pos.top }}>
          <div className="o-acct-head">
            <b>{shortAddress(session.address)}</b>
            <span>{session.name}</span>
            <span className="o-acct-net">
              {network.error ? (
                <span className="r">Solana RPC unreachable</span>
              ) : network.slot === null ? (
                "Solana mainnet · checking…"
              ) : (
                <>
                  Solana mainnet · slot {network.slot.toLocaleString("en-US")} · {network.latency} ms
                </>
              )}
            </span>
          </div>
          <button type="button" role="menuitem" onClick={copy}>
            Copy address
          </button>
          <button type="button" role="menuitem" className="is-danger" onClick={disconnect}>
            Disconnect
          </button>
        </div>
      ) : null}
    </div>
  );
}
