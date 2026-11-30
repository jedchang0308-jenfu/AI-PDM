import { WindowsServiceDeviceRepository, windowsServiceRequestHash } from "@/lib/windows-service-devices";
import {
  assertWindowsServiceKeys,
  windowsServiceUserWriteRoute,
  windowsServiceEnrollmentCreator,
  WindowsServiceHttpError
} from "@/lib/windows-service-admin-route";

export const runtime = "nodejs";
const routePath = "src/app/api/settings/windows-service/enrollments/route.ts";
const headers = { "cache-control": "private, no-store" };

export async function POST(request: Request) {
  return windowsServiceUserWriteRoute(request, routePath, async (client, company, verified, body, canManageAll) => {
    const isCompanyParser = body.isCompanyParser === true;
    assertWindowsServiceKeys(body, isCompanyParser ? ["requestId", "codeHash", "isCompanyParser"] : ["requestId", "codeHash"]);
    if (isCompanyParser && !canManageAll) throw new WindowsServiceHttpError("WINDOWS_SERVICE_COMPANY_PARSER_FORBIDDEN", 403);
    const requestId = typeof body.requestId === "string" ? body.requestId : "";
    const codeHash = typeof body.codeHash === "string" ? body.codeHash.toLowerCase() : "";
    if (!/^[0-9a-f-]{36}$/u.test(requestId) || !/^[a-f0-9]{64}$/u.test(codeHash)) {
      throw new WindowsServiceHttpError("WINDOWS_SERVICE_ENROLLMENT_INPUT_INVALID", 422);
    }
    const repository = new WindowsServiceDeviceRepository(client);
    const result = await repository.createEnrollment({
      companyId: company.companyId,
      requestId,
      codeHash,
      requestHash: windowsServiceRequestHash({ companyId: company.companyId, requestId, codeHash, isCompanyParser }),
      isCompanyParser,
      ...windowsServiceEnrollmentCreator(verified)
    });
    return Response.json({ id: result.enrollment.id, expiresAt: result.enrollment.expiresAt },
      { status: result.created ? 201 : 200, headers });
  });
}
