import type { Env, FetchImpl, Json } from "./types.ts";

type HttpError = Error & { status?: number };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function coingecko(
  path: string,
  params: Record<string, string | number | boolean>,
  env: Env,
  fetchImpl: FetchImpl,
): Promise<Json> {
  const proKey = env.COINGECKO_API_KEY || env.COINGECKO_PRO_API_KEY;
  const demoKey = env.COINGECKO_DEMO_API_KEY;
  const base = proKey ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
  const url = new URL(base + path);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
  const headers: Record<string, string> = { accept: "application/json" };
  if (proKey) headers["x-cg-pro-api-key"] = proKey;
  else if (demoKey) headers["x-cg-demo-api-key"] = demoKey;

  for (let attempt = 1; ; attempt++) {
    const response = await fetchImpl(url, { headers, redirect: "error", signal: AbortSignal.timeout(7000) });
    if (response.ok) return response.json();
    await response.body?.cancel();
    if ((response.status === 429 || response.status >= 500) && attempt < 3) {
      await wait(1000 * attempt);
      continue;
    }
    const error: HttpError = new Error(`CoinGecko request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
}

// GeckoTerminal on-chain data: through the CoinGecko key when one is set, else the keyless public API.
export async function onchain(
  path: string,
  params: Record<string, string | number | boolean>,
  env: Env,
  fetchImpl: FetchImpl = fetch,
): Promise<Json> {
  const proKey = env.COINGECKO_API_KEY || env.COINGECKO_PRO_API_KEY;
  const demoKey = env.COINGECKO_DEMO_API_KEY;
  const base = proKey
    ? "https://pro-api.coingecko.com/api/v3/onchain"
    : demoKey
      ? "https://api.coingecko.com/api/v3/onchain"
      : "https://api.geckoterminal.com/api/v2";
  const url = new URL(base + path);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
  const headers: Record<string, string> = { accept: "application/json" };
  if (proKey) headers["x-cg-pro-api-key"] = proKey;
  else if (demoKey) headers["x-cg-demo-api-key"] = demoKey;
  // The keyless API allows about 30 calls a minute, so a 429 is retried once after a pause.
  for (let attempt = 0; ; attempt++) {
    const response = await fetchImpl(url, { headers, redirect: "error", signal: AbortSignal.timeout(10000) });
    if (response.ok) return response.json();
    await response.body?.cancel();
    if (response.status !== 429 || attempt >= 1) {
      const error: HttpError = new Error(`GeckoTerminal request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    await wait(2500);
  }
}
