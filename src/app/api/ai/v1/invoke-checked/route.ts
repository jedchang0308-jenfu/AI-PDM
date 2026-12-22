import { handleAiApp } from "@/lib/ai-app-http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export function POST(request: Request) { return handleAiApp(request, "invoke-checked"); }
