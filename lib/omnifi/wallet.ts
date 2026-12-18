import { createClient } from "@solana/kit";
import { walletWithoutSigner } from "@solana/kit-plugin-wallet";
import { useConnectedWallet, useDisconnect, useWalletStatus } from "@solana/kit-plugin-wallet/react";
import { useCallback, useSyncExternalStore } from "react";
import { LS_AFTER_CONNECT, LS_DEMO } from "./constants";

// Connection only: OmniFi reads the address and never asks the wallet to sign.
// The chosen wallet is remembered in localStorage and reconnected silently on the next visit.
export const walletClient = createClient().use(
  walletWithoutSigner({ chain: "solana:mainnet", storageKey: "omnifi:wallet" }),
);

export const DEMO_ADDRESS = "DemoW4LLet1111111111111111111111111111111";

export const shortAddress = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;

export type Session = { name: string; address: string; demo: boolean };

/* The demo wallet is a localStorage flag, so it survives reloads and syncs across tabs. */
const demoListeners = new Set<() => void>();
const readDemo = () => {
  try {
    return localStorage.getItem(LS_DEMO) === "1";
  } catch {
    return false;
  }
};
const subscribeDemo = (listener: () => void) => {
  demoListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    demoListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};
export function setDemoWallet(on: boolean) {
  try {
    if (on) localStorage.setItem(LS_DEMO, "1");
    else localStorage.removeItem(LS_DEMO);
  } catch {}
  demoListeners.forEach((l) => l());
}

const noopSubscribe = () => () => {};

/**
 * The signed-in wallet, real or demo.
 * `ready` stays false on the server, on the first client render, and while the wallet plugin is
 * still reconnecting, so a returning user is never sent to the connect screen by mistake.
 */
export function useSession() {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const status = useWalletStatus(walletClient);
  const connected = useConnectedWallet(walletClient);
  const demo = useSyncExternalStore(subscribeDemo, readDemo, () => false);
  const disconnect = useDisconnect(walletClient);

  const ready = mounted && status !== "pending" && status !== "reconnecting";
  const session: Session | null = !mounted
    ? null
    : connected
      ? { name: connected.wallet.name, address: connected.account.address, demo: false }
      : demo
        ? { name: "Demo", address: DEMO_ADDRESS, demo: true }
        : null;

  const hasWallet = Boolean(connected);
  const signOut = useCallback(async () => {
    setDemoWallet(false);
    if (hasWallet) {
      try {
        await disconnect.dispatchAsync();
      } catch {}
    }
  }, [disconnect, hasWallet]);

  return { ready, session, signOut };
}

/** Where to send the user after they connect: the page they asked for, else the planner. */
export function takeAfterConnect() {
  let next = "/perp-planner";
  try {
    const saved = sessionStorage.getItem(LS_AFTER_CONNECT);
    sessionStorage.removeItem(LS_AFTER_CONNECT);
    if (saved && saved.startsWith("/") && !saved.startsWith("//") && saved !== "/" && !saved.startsWith("/connect")) {
      next = saved;
    }
  } catch {}
  return next;
}

export function rememberAfterConnect(path: string) {
  try {
    sessionStorage.setItem(LS_AFTER_CONNECT, path);
  } catch {}
}
