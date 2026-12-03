import { localHostMode, localHostPeople, loginLocalHost, localHostSessionCookie } from "@/lib/local-host";

export const runtime = "nodejs";
export async function GET(request: Request) {
  try {
    if (localHostMode() !== "standalone") return Response.json({ code: "local_host_disabled" }, { status: 404 });
    return Response.json({ people: await localHostPeople(request) }, { headers: { "cache-control": "no-store" } });
  } catch { return Response.json({ code: "local_host_unavailable" }, { status: 503 }); }
}
export async function POST(request: Request) {
  try {
    if (localHostMode() !== "standalone") return Response.json({ code: "local_host_disabled" }, { status: 404 });
    const body = await request.clone().json();
    if (!body || Object.keys(body).join() !== "id" || typeof body.id !== "string") return Response.json({ code: "invalid_person" }, { status: 400 });
    const token = await loginLocalHost(request, body.id);
    return Response.json({ authenticated: true }, { headers: { "cache-control": "no-store",
      "set-cookie": localHostSessionCookie(token) } });
  } catch { return Response.json({ code: "local_host_login_failed" }, { status: 403 }); }
}
