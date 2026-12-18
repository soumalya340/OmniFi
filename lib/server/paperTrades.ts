import { createPublicKey, verify } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { address as toAddress, getAddressDecoder, getAddressEncoder } from "@solana/kit";
import { paperStats } from "../omnifi/paperTrade.ts";
import type { Env, Json } from "./types.ts";

// DER prefix of an Ed25519 public key; the 32 raw key bytes follow it.
const SPKI_ED25519 = Buffer.from("302a300506032b6570032100", "hex");

type NodeHeaders = Record<string, string | string[] | undefined> | undefined;

/** Node request headers can hold arrays and HTTP/2 pseudo-headers, which `new Headers()` rejects. */
export function headersFromNode(headers: NodeHeaders): Headers {
  const result = new Headers();
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (value == null || name.startsWith(":")) continue;
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item == null) continue;
      try {
        result.append(name, String(item));
      } catch {
        /* skip invalid header names or values */
      }
    }
  }
  return result;
}

export async function paperTradesHttp(
  method: string,
  nodeHeaders: NodeHeaders,
  body: unknown,
  env: Env = process.env,
): Promise<Response> {
  try {
    return await paperTradesResponse(method, headersFromNode(nodeHeaders), body, env);
  } catch {
    return Response.json({ error: "Could not save paper trades. Try again shortly." }, { status: 502 });
  }
}

/** The wallet address, once its signature over the sign-in message is valid and recent. */
export function verifyPaperWallet(headers: Headers, now = Date.now()): string | null {
  try {
    const wallet = headers.get("x-paper-wallet");
    const issued = Number(headers.get("x-paper-issued"));
    const signature = headers.get("x-paper-signature");
    if (!wallet || !Number.isSafeInteger(issued) || Math.abs(now - issued) > 10 * 60_000 || !signature) return null;
    // Round-tripping through bytes rejects non-canonical spellings of the same key.
    const keyBytes = getAddressEncoder().encode(toAddress(wallet));
    if (getAddressDecoder().decode(keyBytes) !== wallet) return null;
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519, Buffer.from(keyBytes)]), format: "der", type: "spki" });
    const message = Buffer.from(`OmniFi paper trade history\nWallet: ${wallet}\nIssued: ${issued}`);
    const bytes = Buffer.from(signature, "base64");
    return bytes.length === 64 && verify(null, message, key, bytes) ? wallet : null;
  } catch {
    return null;
  }
}

function validState(state: Json) {
  return (
    state &&
    Number.isFinite(state.balance) &&
    state.balance >= 0 &&
    Array.isArray(state.calls) &&
    state.calls.every(
      (call: Json) =>
        typeof call.id === "string" &&
        call.id.length <= 80 &&
        ["open", "settled"].includes(call.status) &&
        Number.isFinite(call.margin) &&
        call.margin > 0 &&
        (call.status !== "settled" || Number.isFinite(call.pnl)),
    )
  );
}

export async function paperTradesResponse(
  method: string,
  headers: Headers,
  body: unknown,
  env: Env = process.env,
): Promise<Response> {
  const wallet = verifyPaperWallet(headers);
  if (!wallet) return Response.json({ error: "Sign in with your wallet to sync paper trades." }, { status: 401 });
  if (!env.DATABASE_URL) return Response.json({ error: "Paper trade storage is not configured." }, { status: 503 });
  try {
    const sql = neon(env.DATABASE_URL);
    // Created on first use, so a fresh database needs no manual migration.
    await sql`CREATE TABLE IF NOT EXISTS paper_trade_states (
      wallet text PRIMARY KEY,
      state jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
    if (method === "GET") {
      const rows = await sql`SELECT state FROM paper_trade_states WHERE wallet = ${wallet}`;
      const state = rows[0]?.state ?? null;
      return Response.json({ state, stats: paperStats(state?.calls ?? []) }, { headers: { "Cache-Control": "no-store" } });
    }
    if (method !== "PUT") return Response.json({ error: "Method not allowed" }, { status: 405 });
    const sent = (body as { state?: Json } | null)?.state;
    if (JSON.stringify(body ?? "").length > 1_000_000 || !validState(sent)) {
      return Response.json({ error: "Invalid paper trade state." }, { status: 400 });
    }
    await sql`INSERT INTO paper_trade_states (wallet, state) VALUES (${wallet}, ${JSON.stringify(sent)}::jsonb)
      ON CONFLICT (wallet) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`;
    return Response.json({ stats: paperStats(sent.calls) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not save paper trades. Try again shortly." }, { status: 502 });
  }
}
