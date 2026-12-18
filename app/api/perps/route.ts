import { perpsResponse } from "@/lib/server/perps";

export async function GET(request: Request) {
  return perpsResponse(request.url, process.env);
}
