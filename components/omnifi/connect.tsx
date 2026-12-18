"use client";

import { useConnect, useWallets } from "@solana/kit-plugin-wallet/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useOmni } from "@/lib/omnifi/store";
import { DEMO_ADDRESS, setDemoWallet, shortAddress, takeAfterConnect, walletClient } from "@/lib/omnifi/wallet";

const MARK = (
  <svg className="o-mark" viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="12.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <circle cx="16" cy="16" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" opacity=".55" />
    <circle cx="24.84" cy="7.16" r="3.2" fill="currentColor" />
  </svg>
);

const KNOWN = [
  { id: "phantom", name: "Phantom", color: "#ab9ff2", url: "https://phantom.app/download" },
  { id: "solflare", name: "Solflare", color: "#fc9965", url: "https://solflare.com/download" },
  { id: "backpack", name: "Backpack", color: "#e33e3f", url: "https://backpack.app/download" },
];

export function ConnectView() {
  const router = useRouter();
  const { toast } = useOmni();
  const wallets = useWallets(walletClient);
  const connect = useConnect(walletClient);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const finish = (address: string) => {
    toast(`Connected ${shortAddress(address)}`);
    router.push(takeAfterConnect());
  };

  const connectWith = async (id: string, name: string, wallet: (typeof wallets)[number] | undefined, url?: string) => {
    setError(null);
    if (!wallet) {
      if (url) window.open(url, "_blank", "noopener");
      return;
    }
    setBusy(id);
    try {
      const accounts = await connect.dispatchAsync(wallet);
      const address = accounts[0]?.address;
      if (!address) throw new Error("No address returned");
      finish(address);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      setError(
        /reject|denied|cancel|declin/i.test(msg)
          ? `You closed the ${name} request. Try again when ready.`
          : `${name} could not connect. Unlock it and try again.`,
      );
      setBusy(null);
    }
  };

  const detected = (id: string) => wallets.find((w) => w.name.toLowerCase().startsWith(id));
  const others = wallets.filter((w) => !KNOWN.some((k) => w.name.toLowerCase().startsWith(k.id)));

  return (
    <section className="view on" id="v-connect">
      <div className="o-gate">
        <Link className="o-brand o-gate-brand" href="/" aria-label="OmniFi home">
          {MARK}OmniFi
        </Link>
        <div className="o-gate-card" role="region" aria-labelledby="gate-h">
          <p className="o-eyebrow">SIGN IN</p>
          <h1 id="gate-h">
            Connect a wallet
            <br />
            <em>to open OmniFi.</em>
          </h1>
          <p className="o-gate-lede">
            Your wallet is your login. OmniFi only reads your public address. It never asks you to sign a transaction or
            move funds.
          </p>
          <div className="o-wallets">
            {KNOWN.map((k) => {
              const w = detected(k.id);
              const isBusy = busy === k.id;
              return (
                <button
                  key={k.id}
                  type="button"
                  className={`o-wallet${isBusy ? " is-busy" : ""}`}
                  disabled={busy !== null}
                  onClick={() => connectWith(k.id, k.name, w, k.url)}
                >
                  <span className="o-wallet-ico" style={{ background: k.color }}>
                    {k.name[0]}
                  </span>
                  <span>{k.name}</span>
                  <small className={w && !isBusy ? "is-ready" : ""}>
                    {isBusy ? "Check your wallet…" : w ? "Detected" : "Install ↗"}
                  </small>
                </button>
              );
            })}
            {others.map((w) => {
              const isBusy = busy === w.name;
              return (
                <button
                  key={w.name}
                  type="button"
                  className={`o-wallet${isBusy ? " is-busy" : ""}`}
                  disabled={busy !== null}
                  onClick={() => connectWith(w.name, w.name, w)}
                >
                  {/* Wallet Standard icons are data URIs supplied by the extension. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="o-wallet-ico" src={w.icon} alt="" width={36} height={36} />
                  <span>{w.name}</span>
                  <small className={isBusy ? "" : "is-ready"}>{isBusy ? "Check your wallet…" : "Detected"}</small>
                </button>
              );
            })}
          </div>
          {error ? (
            <p className="o-gate-err" role="alert">
              {error}
            </p>
          ) : null}
          <div className="o-gate-or">
            <span>or</span>
          </div>
          <button
            type="button"
            className="t-btn o-gate-demo"
            disabled={busy !== null}
            onClick={() => {
              setDemoWallet(true);
              finish(DEMO_ADDRESS);
            }}
          >
            Continue with a demo wallet
          </button>
          <p className="t-note o-gate-fine">
            Demo mode uses a read-only sample address, so you can try every tool without installing anything.
          </p>
        </div>
        <Link className="t-link o-gate-back" href="/">
          ← Back to home
        </Link>
      </div>
    </section>
  );
}
