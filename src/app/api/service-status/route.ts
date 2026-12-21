import { getAsyncDatabaseClient } from "@/lib/db-async-provider";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET() {
  if (["postgres","cloud_sql_postgres"].includes(process.env.PDM_DB_PROVIDER ?? "")) {
    try {
      const row = await getAsyncDatabaseClient().queryOne<{
        event_id:string; starts_at:Date; updated_at:Date; expires_at:Date
      }>(`SELECT event_id, starts_at, updated_at, expires_at FROM ai_pdm_core.service_notice
          WHERE NOT cancelled AND expires_at > statement_timestamp()`);
      if (row) return Response.json({version:1,state:"scheduled",scope:"all",eventId:row.event_id,
        startsAt:row.starts_at,updatedAt:row.updated_at,expiresAt:row.expires_at}, {headers});
    } catch {
      return Response.json({code:"STATUS_UNAVAILABLE"}, {status:503,headers});
    }
  }
  const now = Date.now();
  return Response.json({
    version: 1, state: "ready", scope: "all", eventId: "pdm-serving",
    updatedAt: new Date(now).toISOString(), expiresAt: new Date(now + 90_000).toISOString()
  }, { headers });
}
