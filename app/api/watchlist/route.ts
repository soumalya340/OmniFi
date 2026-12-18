import { watchlistResponse } from "@/lib/server/watchlist";

export async function GET(request: Request) {
  return watchlistResponse(request.url, process.env);
}
