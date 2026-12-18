import { paperTradesResponse } from "@/lib/server/paperTrades";

// Every call is authorised by a wallet signature in the request headers; see verifyPaperWallet.
export async function GET(request: Request) {
  return paperTradesResponse("GET", request.headers, null, process.env);
}

export async function PUT(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid paper trade state." }, { status: 400 });
  }
  return paperTradesResponse("PUT", request.headers, body, process.env);
}
