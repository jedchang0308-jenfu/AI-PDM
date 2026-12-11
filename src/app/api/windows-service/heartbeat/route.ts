import { windowsServiceReport } from "@/lib/windows-service-report";

export const runtime = "nodejs";

export function POST(request: Request) {
  return windowsServiceReport(request, false);
}
