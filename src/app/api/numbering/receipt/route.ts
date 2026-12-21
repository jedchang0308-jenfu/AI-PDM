import { bomCommandContext, bomJson, withBomRoute } from "@/lib/independent-bom/route";
import { POST as create } from "../records/route";
import { POST as part } from "../roots/[rootCode]/parts/route";
import { POST as drawing } from "../roots/[rootCode]/drawings/route";
import { POST as pair } from "../roots/[rootCode]/drawing-part/route";

// A separate URL fails closed on older revisions. POST carries the original
// private fields for receipt comparison without placing them in logs or URLs.
export async function POST(request: Request) {
  const key = request.headers.get("idempotency-key");
  const endpoint = request.headers.get("x-pdm-numbering-endpoint") ?? "";
  const bom = /^\/api\/pdm\/boms\/([a-zA-Z0-9_-]+)\/works\/([a-zA-Z0-9_-]+)$/u.exec(endpoint);
  if (bom) {
    const original = new Request(new URL(endpoint, request.url), {
      method: "PATCH", headers: request.headers, body: await request.text()
    });
    return withBomRoute(original, "src/app/api/pdm/boms/[bomId]/works/[workId]/route.ts", "PATCH",
      "numbering.workspace.update", async service => service.save(bom[1], bom[2], await bomJson(original),
        { ...bomCommandContext(original), lookupOnly: true }));
  }
  const match = /^\/api\/numbering\/roots\/([A-Za-z0-9_-]+)\/(parts|drawings|drawing-part)$/u.exec(endpoint);
  if (!key || !/^[a-f0-9-]{36}$/iu.test(key) || (!match && endpoint !== "/api/numbering/records"))
    return Response.json({ code: "invalid_lookup" }, { status: 400 });
  const headers = new Headers(request.headers);
  headers.set("x-pdm-receipt-only", "1");
  const original = new Request(new URL(endpoint, request.url), { method: "POST", headers, body: await request.text() });
  const handler = match?.[2] === "parts" ? part : match?.[2] === "drawings" ? drawing : pair;
  const result = match ? await handler(original, { params: Promise.resolve({ rootCode: match[1] }) }) : await create(original);
  if (!result.ok) return Response.json({ code: "receipt_unconfirmed" },
    { status: [401,403,503].includes(result.status) ? result.status : 409, headers: { "cache-control": "no-store" } });
  return new Response(result.body, { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
