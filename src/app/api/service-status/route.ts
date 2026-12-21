// Serving mode only. No session, storage, or upstream lookup.
export function GET() {
  const now = Date.now();
  return Response.json({
    version: 1, state: "ready", scope: "all", eventId: "pdm-serving",
    updatedAt: new Date(now).toISOString(), expiresAt: new Date(now + 90_000).toISOString()
  }, { headers: { "Cache-Control": "no-store" } });
}
