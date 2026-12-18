import { lpToolkitResponse } from "@/lib/server/lpToolkit";

export async function GET(request: Request) {
  return lpToolkitResponse(request.url, process.env);
}
