import { createClient } from "@solana/kit";
import { walletWithoutSigner } from "@solana/kit-plugin-wallet";
import { useConnectedWallet, useDisconnect, useWalletStatus } from "@solana/kit-plugin-wallet/react";
import { useCallback, useSyncExternalStore } from "react";
import { LS_AFTER_CONNECT } from "./constants";

// Connection only: OmniFi reads the address and never asks the wallet to sign.
// The chosen wallet is remembered in localStorage and reconnected silently on the next visit.
export const walletClient = createClient().use(
  walletWithoutSigner({ chain: "solana:mainnet", storageKey: "omnifi:wallet" }),
);

export const shortAddress = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;

export type Session = { name: string; address: string };

const noopSubscribe = () => () => {};

/**
 * `ready` stays false on the server, on the first client render, and while the wallet plugin is
 * still reconnecting, so a returning user is never sent to the connect screen by mistake.
 */
export function useSession() {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const status = useWalletStatus(walletClient);
  const connected = useConnectedWallet(walletClient);
  const disconnect = useDisconnect(walletClient);

  const ready = mounted && status !== "pending" && status !== "reconnecting";
  const session: Session | null = mounted && connected
    ? { name: connected.wallet.name, address: connected.account.address }
    : null;

  const hasWallet = Boolean(connected);
  const signOut = useCallback(async () => {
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
