"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PaperWalletApprovalRequiredError, paperRequest, type SignMessage } from "./paperSync.ts";
import {
  PAPER_START_BALANCE,
  PAPER_STORAGE_KEY,
  settlePaperCalls,
  type PaperQuote,
  type PaperState,
} from "./paperTrade.ts";

/** "local": saved in this browser only. A wallet address: saved to the cloud too. null: still loading. */
export type PaperSync = "local" | string | null;

export function readPaper(wallet: string | null): PaperState {
  try {
    const ownerKey = `${PAPER_STORAGE_KEY}-owner`;
    let raw = localStorage.getItem(wallet ? `${PAPER_STORAGE_KEY}-${wallet}` : PAPER_STORAGE_KEY);
    // The first wallet to connect on a device inherits the anonymous history already there.
    if (!raw && wallet && (!localStorage.getItem(ownerKey) || localStorage.getItem(ownerKey) === wallet)) {
      raw = localStorage.getItem(PAPER_STORAGE_KEY);
      if (raw) localStorage.setItem(ownerKey, wallet);
    }
    const saved = JSON.parse(raw || "null");
    if (saved && Number.isFinite(saved.balance) && saved.balance >= 0 && Array.isArray(saved.calls)) return saved;
  } catch {
    /* storage may be unavailable */
  }
  return { balance: PAPER_START_BALANCE, calls: [] };
}

/**
 * The paper balance and calls. Kept in this browser; with a wallet that can sign messages and a configured
 * database they are also saved to the cloud. Nothing here ever opens a wallet prompt on its own: the signature
 * is only requested when the person presses "Sync paper trades to cloud".
 */
export function usePaper(
  wallet: string | null,
  signMessage: SignMessage | null,
  quotes: Record<string, PaperQuote | undefined>,
) {
  const [paper, setPaper] = useState<PaperState>(() => readPaper(null));
  const [now, setNow] = useState(() => Date.now());
  const [sync, setSync] = useState<{ key: string; ready: PaperSync; error: string }>({ key: "\0", ready: null, error: "" });
  const key = wallet ?? "";
  const syncReady = sync.key === key ? sync.ready : null;
  const syncError = sync.key === key ? sync.error : "";
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const cloudLoadedWallet = useRef<string | null>(null);
  const quotesRef = useRef(quotes);
  useEffect(() => {
    quotesRef.current = quotes;
  });

  // Load this wallet's calls: from the cloud if a signature is already approved, otherwise from this browser.
  useEffect(() => {
    let active = true;
    const done = (ready: PaperSync, error = "") => active && setSync({ key, ready, error });
    const load = async () => {
      if (!wallet) {
        setPaper(readPaper(null));
        done("local");
        return;
      }
      if (!signMessage) {
        setPaper(readPaper(wallet));
        done("local", "This wallet cannot sign messages, so trades are saved on this device only.");
        return;
      }
      try {
        const data = await paperRequest("GET", wallet, signMessage);
        if (!active) return;
        cloudLoadedWallet.current = wallet;
        setPaper(data.state || readPaper(wallet));
        done(wallet);
      } catch (error) {
        if (!active) return;
        setPaper(readPaper(wallet));
        done("local", error instanceof PaperWalletApprovalRequiredError ? "" : (error as Error).message);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [wallet, signMessage, key]);

  // Save every change here, and to the cloud when it is connected.
  useEffect(() => {
    if (!syncReady) return;
    try {
      localStorage.setItem(wallet ? `${PAPER_STORAGE_KEY}-${wallet}` : PAPER_STORAGE_KEY, JSON.stringify(paper));
    } catch {
      /* storage may be unavailable */
    }
    if (syncReady !== wallet || !wallet || !signMessage) return;
    const timer = setTimeout(() => {
      saveQueue.current = saveQueue.current
        .catch(() => {})
        .then(() => paperRequest("PUT", wallet, signMessage, paper))
        .then(() => setSync({ key, ready: syncReady, error: "" }))
        .catch((error) => {
          if (error instanceof PaperWalletApprovalRequiredError) setSync({ key, ready: "local", error: "" });
          else setSync({ key, ready: syncReady, error: error.message });
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [paper, syncReady, wallet, signMessage, key]);

  // Settlement runs on a one-second beat against the latest quotes, so a call closes on the first fresh quote after it is due.
  useEffect(() => {
    const timer = setInterval(() => {
      const at = Date.now();
      setNow(at);
      setPaper((previous) => settlePaperCalls(previous, quotesRef.current, at));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  /** The one place a wallet prompt may appear: the person asked to sync. */
  const syncNow = useCallback(() => {
    if (!wallet || !signMessage) return;
    setSync((previous) => ({ ...previous, key, error: "" }));
    const resumed = cloudLoadedWallet.current === wallet;
    paperRequest(resumed ? "PUT" : "GET", wallet, signMessage, resumed ? paper : undefined, { interactive: true })
      .then((data) => {
        if (!resumed) {
          cloudLoadedWallet.current = wallet;
          setPaper(data.state || readPaper(wallet));
        }
        setSync({ key, ready: wallet, error: "" });
      })
      .catch((error) => setSync((previous) => ({ ...previous, key, error: error.message })));
  }, [wallet, signMessage, paper, key]);

  return { paper, setPaper, now, syncReady, syncError, syncNow };
}
