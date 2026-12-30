import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/settings/windows-service/installer/route";
import { readWindowsServiceInstaller } from "./windows-service-installer";

vi.mock("./windows-service-installer", async importOriginal => ({
  ...await importOriginal<typeof import("./windows-service-installer")>(),
  readWindowsServiceInstaller: vi.fn()
}));
it("rejects anonymous requests using the actual download policy", async () => {
  const { windowsServiceUserReadRoute } = await vi.importActual<typeof import("./windows-service-admin-route")>("./windows-service-admin-route");
  const read = vi.fn();
  const response = await windowsServiceUserReadRoute(new Request(site), "src/app/api/settings/windows-service/installer/route.ts", read);
  expect(response.status).toBe(401);
  expect(read).not.toHaveBeenCalled();
});

const session = vi.hoisted(() => ({ status: 200 }));
vi.mock("./windows-service-admin-route", () => ({
  windowsServiceUserReadRoute: (_request: Request, _path: string, read: () => Promise<Response>) =>
    session.status === 200 ? read() : new Response(null, { status: session.status })
}));
const site = "https://ai-pdm-stg-1055054506544.asia-east1.run.app";
const revision = "a".repeat(40);
const testVersion = "stg." + revision.slice(0, 16);
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); session.status = 200; });

it.each([401, 403])("does not read installer after access denial %i", async status => {
  session.status = status;
  expect((await GET(new Request(site))).status).toBe(status);
  expect(readWindowsServiceInstaller).not.toHaveBeenCalled();
});

it.each([
  [site, testVersion, revision, 200],
  [site, testVersion, "b".repeat(40), 503],
  [site, "0.1.0", revision, 503],
  ["https://pdm.example", testVersion, revision, 503],
  ["https://pdm.example", "0.1.0", revision, 200]
] as const)("binds %s and %s to the serving revision", async (origin, version, source, status) => {
  vi.stubEnv("PDM_PUBLIC_BASE_URL", origin);
  vi.stubEnv("PDM_SOURCE_REVISION", source);
  const fileName = `AI-PDM-Windows-Setup-${version}.exe`;
  const bytes = Buffer.from("MZ");
  vi.mocked(readWindowsServiceInstaller).mockResolvedValueOnce({ bytes, manifest: {
    version, fileName, sourceRevision: revision, sha256: "f".repeat(64), size: bytes.length,
    protocolVersion: 1, contractVersion: "ai-pdm.windows-service-installer.v1"
  } });
  const response = await GET(new Request(origin));
  expect(response.status).toBe(status);
  if (status === 200) {
    expect(response.headers.get("content-disposition")).toContain(fileName);
    expect(response.headers.get("x-content-sha256")).toBe("f".repeat(64));
    expect(response.headers.get("x-pdm-windows-service-version")).toBe(version);
    expect(await response.text()).toBe("MZ");
  } else expect(response.headers.has("content-disposition")).toBe(false);
});

if (process.env.DEV125_STG_ARTIFACT) {
  it("serves the verified STG executable byte for byte after authorization", async () => {
    const { readWindowsServiceInstaller: read } = await vi.importActual<typeof import("./windows-service-installer")>("./windows-service-installer");
    const artifact = await read(process.env.DEV125_STG_ARTIFACT);
    vi.stubEnv("PDM_PUBLIC_BASE_URL", site);
    vi.stubEnv("PDM_SOURCE_REVISION", artifact.manifest.sourceRevision);
    vi.mocked(readWindowsServiceInstaller).mockResolvedValueOnce(artifact);
    const response = await GET(new Request(site));
    expect(response.status).toBe(200);
    const body = Buffer.from(await response.arrayBuffer());
    expect(body.length).toBe(artifact.manifest.size);
    expect(createHash("sha256").update(body).digest("hex")).toBe(artifact.manifest.sha256);
  });
}
