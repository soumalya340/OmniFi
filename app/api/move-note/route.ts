import { moveNoteResponse } from "@/lib/server/moveNotes";

export async function GET(request: Request) {
  return moveNoteResponse(request.url, process.env);
}
