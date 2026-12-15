import { handleAiApp } from "@/lib/ai-app-http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export function GET(request: Request) { return handleAiApp(request, "describe"); }
