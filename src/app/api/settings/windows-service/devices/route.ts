import { WindowsServiceDeviceRepository } from "@/lib/windows-service-devices";
import {
  assertWindowsServiceKeys, WindowsServiceHttpError, windowsServiceUserReadRoute, windowsServiceUserWriteRoute
} from "@/lib/windows-service-admin-route";
import { getActiveSolidWorksDocumentManagerKeyIdentity } from "@/lib/settings-secret-lifecycle";

export const runtime = "nodejs";
const routePath = "src/app/api/settings/windows-service/devices/route.ts";
const headers = { "cache-control": "private, no-store" };

export async function GET(request: Request) {
  return windowsServiceUserReadRoute(request, routePath, async (client, company, verified, canManageAll) => {
    const repository = new WindowsServiceDeviceRepository(client);
    const devices = await repository.list(company.companyId, canManageAll ? undefined : verified.session.principalId);
    const dispatch = await repository.getCompanyDispatch(company.companyId);
    const activeKey = canManageAll && devices.some(device => device.isCompanyParser)
      ? await getActiveSolidWorksDocumentManagerKeyIdentity(client) : null;
    return Response.json({ devices: devices.map((device) => ({
      id: device.id,
      name: device.name,
      serviceVersion: device.serviceVersion,
      status: device.status,
      connection: device.connection,
      capabilities: device.capabilities,
      lastSeenAt: device.lastSeenAt,
      rowVersion: device.rowVersion,
      ownedByCurrentUser: !device.isCompanyParser && device.ownerPrincipalId === verified.session.principalId,
      ...(device.isCompanyParser ? { isCompanyParser: true, companyCheck: device.companyCheck,
        companyCheckEvidence: device.companyCheckEvidence ? {
          checkId: device.companyCheckEvidence.checkId, checkedAt: device.companyCheckEvidence.checkedAt,
          serviceVersion: device.companyCheckEvidence.serviceVersion, keyVersion: device.companyCheckEvidence.keyVersion,
          capabilities: device.companyCheckEvidence.capabilities
        } : null,
        companyCheckCanEnable: Boolean(device.companyCheck === "ready" && device.companyCheckEvidence && activeKey &&
          device.companyCheckEvidence.keyVersion === activeKey.version &&
          device.companyCheckEvidence.keyFingerprint === activeKey.fingerprint),
        companyDispatchEnabled: dispatch?.enabled === true && dispatch.device_id === device.id } : {})
    })), canManageAll, sharedEnabled: dispatch?.enabled === true }, { headers });
  });
}

export async function POST(request: Request) {
  return windowsServiceUserWriteRoute(request, routePath, async (client, company, verified, body, canManageAll) => {
    if (!canManageAll) throw new WindowsServiceHttpError("WINDOWS_SERVICE_COMPANY_PARSER_FORBIDDEN", 403);
    assertWindowsServiceKeys(body, ["deviceId", "action"]);
    const { action, deviceId } = body;
    if (typeof deviceId !== "string" || (action !== "promote" && action !== "check" && action !== "enable" && action !== "pause")) {
      throw new WindowsServiceHttpError("WINDOWS_SERVICE_COMPANY_PARSER_INPUT_INVALID", 422);
    }
    const repository = new WindowsServiceDeviceRepository(client);
    if (action === "promote") {
      await repository.promoteToCompanyParser({ companyId: company.companyId, deviceId, actorPrincipalId: verified.session.principalId });
      return Response.json({ ok: true }, { headers });
    }
    const keyIdentity = action === "enable" ? await getActiveSolidWorksDocumentManagerKeyIdentity(client) : null;
    if (action === "enable" && !keyIdentity) {
      throw new WindowsServiceHttpError("WINDOWS_SERVICE_COMPANY_PARSER_KEY_UNAVAILABLE", 409);
    }
    await repository.configureCompanyParser({ deviceId, action,
      companyId: company.companyId, actorPrincipalId: verified.session.principalId,
      ...(action === "enable" ? { keyVersion: keyIdentity!.version, keyFingerprint: keyIdentity!.fingerprint } : {}) });
    return Response.json({ ok: true }, { headers });
  });
}
