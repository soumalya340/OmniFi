import assert from "node:assert/strict";
import { test } from "node:test";
import { rwaResponse, shapePool } from "./rwa.ts";

test("shapePool reduces a saved row to what the page shows", () => {
  const pool = shapePool({
    network: "solana", pool_address: "abc", name: "TSLAx / USDC", dex: "orca", liquidity_usd: 1200000, volume_24h_usd: "x",
    pool_fee_percentage: 0.3, transactions_24h: 40, price_change_24h_pct: -1.5,
    rwa_tokens: [{ rwa_id: "tesla", token_id: "tslax" }, { rwa_id: "tesla", token_id: "tslax" }], categories: ["tokenized-stocks"],
  });
  assert.deepEqual(pool, {
    network: "solana", address: "abc", name: "TSLAx / USDC", dex: "orca", liquidity: 1200000, volume24h: null, fee: 0.3,
    trades24h: 40, priceChange24h: -1.5, tokens: ["tslax"], categories: ["tokenized-stocks"],
  });
});

test("without a synced directory, filter featured pools and match quotes by address", async () => {
  const response = await rwaResponse("http://x/api/rwa?network=eth&q=gold", {}, async (url) => {
    const address = url.pathname.split("/").at(-1)!.split(",")[1];
    return Response.json({ data: [{ attributes: { address, reserve_in_usd: "1500" } }] });
  });
  const data = await response.json();
  assert.equal(data.featured, true);
  assert.equal(data.pools.length, 2);
  assert.equal(data.pools[0].name, "PAXG / USDC");
  assert.equal(data.pools[0].liquidity, 1500);
  assert.equal(data.pools[1].liquidity, null);
  assert.ok(data.networks.includes("solana"));
});
