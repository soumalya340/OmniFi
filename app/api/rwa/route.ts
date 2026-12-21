import { rwaResponse } from "@/lib/server/rwa";

export async function GET(request: Request) {
  return rwaResponse(request.url, process.env);
}
