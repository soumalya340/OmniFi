import { solanaSlotResponse } from "@/lib/server/solana";

export async function GET(request: Request) {
  return solanaSlotResponse(request.url, process.env);
}
