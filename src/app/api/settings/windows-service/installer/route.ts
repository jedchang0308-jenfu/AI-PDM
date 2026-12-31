import { readWindowsServiceInstaller, WindowsServiceInstallerError } from "@/lib/windows-service-installer";
import { windowsServiceUserReadRoute } from "@/lib/windows-service-admin-route";

export const runtime = "nodejs";
const routePath = "src/app/api/settings/windows-service/installer/route.ts";

export async function GET(request: Request) {
  return windowsServiceUserReadRoute(request, routePath, async () => {
    try {
      const { manifest, bytes } = await readWindowsServiceInstaller();
      const staging = "https://ai-pdm-stg-1055054506544.asia-east1.run.app";
      const configured = process.env.PDM_PUBLIC_BASE_URL?.replace(/\/$/, "");
      const isTestPackage = manifest.version.startsWith("stg.");
      if (isTestPackage !== (configured === staging) ||
          (new URL(request.url).origin === staging && !isTestPackage) ||
          manifest.fileName !== `AI-PDM-Windows-Setup-${manifest.version}.exe` ||
          (isTestPackage && (manifest.sourceRevision !== process.env.PDM_SOURCE_REVISION ||
            manifest.version !== "stg." + manifest.sourceRevision.slice(0, 16)))) {
        throw new WindowsServiceInstallerError();
      }
      return new Response(bytes, { headers: {
        "cache-control": "private, no-store",
        "content-disposition": `attachment; filename="${manifest.fileName}"`,
        "content-length": String(bytes.byteLength),
        "content-type": "application/vnd.microsoft.portable-executable",
        "x-content-sha256": manifest.sha256,
        "x-pdm-source-revision": manifest.sourceRevision,
        "x-pdm-windows-service-version": manifest.version
      } });
    } catch (error) {
      if (error instanceof WindowsServiceInstallerError) {
        return Response.json({ error: error.code }, { status: error.status,
          headers: { "cache-control": "private, no-store" } });
      }
      throw error;
    }
  });
}
