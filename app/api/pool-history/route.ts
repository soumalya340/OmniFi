import { poolHistoryResponse } from "@/lib/server/poolHistory";

export async function GET(request: Request) {
  return poolHistoryResponse(request.url, process.env);
}
