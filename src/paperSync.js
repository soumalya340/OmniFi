const encoder = new TextEncoder();
let cached = null;
let pending = null;

export class PaperWalletApprovalRequiredError extends Error {
  constructor() { super('Wallet approval is needed to sync paper trades.'); }
}

async function authHeaders(publicKey, signMessage, interactive) {
  const wallet = publicKey.toBase58();
  if (!cached || cached.wallet !== wallet || Date.now() - cached.issued > 8 * 60_000) {
    if (!interactive && pending?.wallet !== wallet) throw new PaperWalletApprovalRequiredError();
    if (pending?.wallet !== wallet) {
      const promise = (async () => {
        const issued = Date.now();
        const message = encoder.encode(`OmniFi paper trade history\nWallet: ${wallet}\nIssued: ${issued}`);
        const signature = await signMessage(message);
        return { wallet, issued, signature: btoa(String.fromCharCode(...signature)) };
      })();
      pending = { wallet, promise };
    }
    const current = pending;
    try {
      const authorization = await current.promise;
      if (authorization.wallet === wallet) cached = authorization;
      return { 'x-paper-wallet': authorization.wallet, 'x-paper-issued': String(authorization.issued), 'x-paper-signature': authorization.signature };
    }
    finally { if (pending === current) pending = null; }
  }
  return { 'x-paper-wallet': cached.wallet, 'x-paper-issued': String(cached.issued), 'x-paper-signature': cached.signature };
}

export async function paperRequest(method, publicKey, signMessage, state, { interactive = false } = {}) {
  const headers = await authHeaders(publicKey, signMessage, interactive);
  const response = await fetch('/api/paper-trades', { method, headers: { ...headers, ...(state ? { 'content-type': 'application/json' } : {}) },
    ...(state ? { body: JSON.stringify({ state }) } : {}) });
  let data;
  try { data = JSON.parse(await response.text()); }
  catch { throw new Error('Could not save paper trades. Try again shortly.'); }
  if (!response.ok) throw new Error(data.error || 'Paper trade sync failed.');
  return data;
}
