const encoder = new TextEncoder();

export class PaperWalletApprovalRequiredError extends Error {
  constructor() {
    super("Wallet approval is needed to sync paper trades.");
  }
}

type Authorization = { wallet: string; issued: number; signature: string };
export type SignMessage = (message: Uint8Array) => Promise<Uint8Array>;

let cached: Authorization | null = null;
let pending: { wallet: string; promise: Promise<Authorization> } | null = null;

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const headersOf = (a: Authorization) => ({
  "x-paper-wallet": a.wallet,
  "x-paper-issued": String(a.issued),
  "x-paper-signature": a.signature,
});

// A signature is good for ten minutes server-side, so it is reused for eight and asked for again after that.
// Without `interactive`, a stale signature is never re-requested: that would pop a wallet prompt unprompted.
async function authHeaders(wallet: string, signMessage: SignMessage, interactive: boolean) {
  if (!cached || cached.wallet !== wallet || Date.now() - cached.issued > 8 * 60_000) {
    if (!interactive && pending?.wallet !== wallet) throw new PaperWalletApprovalRequiredError();
    if (pending?.wallet !== wallet) {
      const promise = (async () => {
        const issued = Date.now();
        const message = encoder.encode(`OmniFi paper trade history\nWallet: ${wallet}\nIssued: ${issued}`);
        const signature = await signMessage(message);
        return { wallet, issued, signature: toBase64(signature) };
      })();
      pending = { wallet, promise };
    }
    const current = pending;
    try {
      const authorization = await current.promise;
      if (authorization.wallet === wallet) cached = authorization;
      return headersOf(authorization);
    } finally {
      if (pending === current) pending = null;
    }
  }
  return headersOf(cached);
}

export const resetPaperSyncAuth = () => {
  cached = null;
  pending = null;
};

export async function paperRequest(
  method: "GET" | "PUT",
  wallet: string,
  signMessage: SignMessage,
  state?: unknown,
  { interactive = false }: { interactive?: boolean } = {},
) {
  const headers = await authHeaders(wallet, signMessage, interactive);
  const response = await fetch("/api/paper-trades", {
    method,
    headers: { ...headers, ...(state ? { "content-type": "application/json" } : {}) },
    ...(state ? { body: JSON.stringify({ state }) } : {}),
  });
  let data;
  try {
    data = JSON.parse(await response.text());
  } catch {
    throw new Error("Could not save paper trades. Try again shortly.");
  }
  if (!response.ok) throw new Error(data.error || "Paper trade sync failed.");
  return data;
}
