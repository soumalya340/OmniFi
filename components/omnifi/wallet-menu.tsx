"use client";

import { useConnect, useConnectedWallet, useDisconnect, useWallets, useWalletStatus } from "@solana/kit-plugin-wallet/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useOmni } from "@/lib/omnifi/store";
import { shortAddress, walletClient } from "@/lib/omnifi/wallet";

const INSTALL = [
  { name: "Phantom", href: "https://phantom.com/download" },
  { name: "Solflare", href: "https://solflare.com/download" },
  { name: "Backpack", href: "https://backpack.app/download" },
];

function errorText(error: unknown) {
  const msg = error instanceof Error ? error.message : String(error);
  return /reject|denied|cancel/i.test(msg) ? "Connection request was declined in the wallet" : `Couldn't connect: ${msg}`;
}

const noop = () => () => {};

function WalletGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3" />
      <path d="M21 8h-5a3 3 0 0 0 0 6h5z" />
    </svg>
  );
}

// The wallet store only exists in the browser and is already settled by the first client render,
// so the server markup can never match it. Render a fixed placeholder through hydration, then swap.
export function WalletMenu() {
  const isClient = useSyncExternalStore(noop, () => true, () => false);
  if (isClient) return <LiveWalletMenu />;
  return (
    <div className="wm">
      <button className="wallet-btn" type="button" aria-label="Connect wallet" data-label="Connect wallet" disabled>
        <WalletGlyph />
      </button>
    </div>
  );
}

function WalletIcon({ src }: { src: string }) {
  // Wallet Standard icons are data URIs supplied by the extension, so next/image adds nothing here.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="wm-icon" src={src} alt="" width={20} height={20} />;
}

function LiveWalletMenu() {
  const { toast } = useOmni();
  const status = useWalletStatus(walletClient);
  const wallets = useWallets(walletClient);
  const connected = useConnectedWallet(walletClient);
  const connect = useConnect(walletClient);
  const disconnect = useDisconnect(walletClient);
  // The menu remembers the address it was opened for, so it closes itself once a connection changes that.
  const [openFor, setOpenFor] = useState<string | null | undefined>(undefined);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (connect.error) toast(errorText(connect.error));
  }, [connect.error, toast]);

  const address = connected?.account.address;
  const open = openFor !== undefined && openFor === (address ?? null);
  const setOpen = (next: boolean) => setOpenFor(next ? (address ?? null) : undefined);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpenFor(undefined);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenFor(undefined);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const busy = status === "connecting" || status === "reconnecting" || status === "disconnecting";
  const label = address
    ? shortAddress(address)
    : status === "connecting"
      ? "Connecting…"
      : status === "reconnecting"
        ? "Reconnecting…"
        : "Connect wallet";

  const copy = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      toast("Address copied");
    } catch {
      toast("Couldn't copy the address");
    }
  };

  return (
    <div className="wm" ref={root}>
      <button
        className="wallet-btn"
        type="button"
        title={address ?? "Connect wallet"}
        aria-label={address ? `Wallet ${address}` : label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-busy={busy}
        data-label={label}
        data-connected={address ? "1" : undefined}
        disabled={status === "pending"}
        onClick={() => setOpen(!open)}
      >
        {connected ? (
          <WalletIcon src={connected.wallet.icon} />
        ) : (
          <WalletGlyph />
        )}
      </button>

      {open ? (
        <div className="wm-pop" role="menu" aria-label={address ? "Wallet" : "Choose a wallet"}>
          {address && connected ? (
            <>
              <div className="wm-head">
                <WalletIcon src={connected.wallet.icon} />
                <span>{connected.wallet.name}</span>
              </div>
              <p className="wm-addr">{address}</p>
              <button type="button" role="menuitem" className="wm-item" onClick={copy}>
                Copy address
              </button>
              <a
                role="menuitem"
                className="wm-item"
                href={`https://solscan.io/account/${address}`}
                target="_blank"
                rel="noreferrer"
              >
                View on Solscan
              </a>
              <button
                type="button"
                role="menuitem"
                className="wm-item"
                disabled={disconnect.isRunning}
                onClick={() => {
                  disconnect.dispatch();
                  setOpen(false);
                }}
              >
                Disconnect
              </button>
            </>
          ) : wallets.length ? (
            <>
              <p className="wm-title">Connect a Solana wallet</p>
              {wallets.map((w) => (
                <button
                  key={w.name}
                  type="button"
                  role="menuitem"
                  className="wm-item"
                  disabled={busy}
                  onClick={() => connect.dispatch(w)}
                >
                  <WalletIcon src={w.icon} />
                  {w.name}
                </button>
              ))}
              <p className="wm-note">OmniFi only reads your address. It never asks you to sign.</p>
            </>
          ) : (
            <>
              <p className="wm-title">No Solana wallet found</p>
              <p className="wm-note">Install one, then reload this page.</p>
              {INSTALL.map((w) => (
                <a key={w.name} role="menuitem" className="wm-item" href={w.href} target="_blank" rel="noreferrer">
                  Get {w.name}
                </a>
              ))}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
