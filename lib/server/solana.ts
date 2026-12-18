import type { Env, FetchImpl } from "./types.ts";

// Mainnet slot for the header. Solana's public mainnet RPC rejects browser requests (403),
// so the page asks this server instead. SOLANA_MAINNET_RPC_URL can point at a private RPC.
export const MAINNET_RPC = "https://api.mainnet-beta.solana.com";

type SlotBody = { network: "mainnet"; slot: number; checkedAt: number };
let cached: { body: SlotBody; expires: number } | null = null;

export async function solanaSlotResponse(
  _url: string,
  env: Env = process.env,
  fetchImpl: FetchImpl = fetch,
): Promise<Response> {
  if (cached && cached.expires > Date.now()) {
    return Response.json(cached.body, { headers: { "Cache-Control": "no-store" } });
  }
  const rpc = env.SOLANA_MAINNET_RPC_URL || MAINNET_RPC;
  try {
    const response = await fetchImpl(new URL(rpc), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [{ commitment: "confirmed" }] }),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    const body = await response.json();
    if (!response.ok || !Number.isSafeInteger(body.result)) throw new Error("bad response");
    const result: SlotBody = { network: "mainnet", slot: body.result, checkedAt: Date.now() };
    cached = { body: result, expires: Date.now() + 2000 };
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json(
      { error: "Solana mainnet RPC is unreachable right now." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export const resetSlotCache = () => {
  cached = null;
};
