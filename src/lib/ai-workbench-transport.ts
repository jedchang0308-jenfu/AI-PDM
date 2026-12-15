import { createHash } from "node:crypto";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";

/** Server-only MVCC stamp. Includes readable app business tuples, never bytes
 * or values, and deliberately excludes auth/transport/audit bookkeeping.
 * Any business drift invalidates continuation conservatively; callers receive
 * neither this stamp nor restricted identities/counts. No upstream query. */
export async function aiWorkbenchSourceStamp(db: AsyncDatabaseClient) {
  const tables=await db.query<{name:string}>(`SELECT c.relname AS name
    FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='ai_pdm_core' AND c.relkind IN ('r','p')
      AND pg_catalog.has_table_privilege(current_user,c.oid,'SELECT')
      AND c.relname !~ '^(ai_app_|principal_|account_session|auth_|platform_command_|storage_access_audit|audit_|schema_migrations|dev[0-9]+_fixture|worker_heartbeat)'
    ORDER BY c.relname`);
  const hash=createHash("sha256");
  for(const {name} of tables) {
    if(!/^[a-z][a-z0-9_]*$/u.test(name))throw Error("AI_NATIVE_SOURCE_TABLE_INVALID");
    const row=await db.queryOne<{stamp:string}>(`SELECT md5(COALESCE(string_agg(xmin::text || ':' || ctid::text,',' ORDER BY ctid),'')) AS stamp FROM ai_pdm_core."${name}"`);
    hash.update(name).update(":").update(row?.stamp??"").update("\n");
  }
  return hash.digest("hex");
}
