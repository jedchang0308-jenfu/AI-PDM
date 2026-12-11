import { handlePdmSessionPublication } from "@/lib/pdm-session-publication";
export const runtime = "nodejs";
export function POST(request: Request) {
  return handlePdmSessionPublication(request, false);
}
