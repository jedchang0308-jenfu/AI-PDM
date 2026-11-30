import { NextResponse } from "next/server";
import { getAsyncDatabaseClient } from "@/lib/db-async-provider";
import { authenticateWindowsServiceDevice, windowsServiceDeviceErrorResponse } from "@/lib/windows-service-device-auth";
import { WindowsServiceDeviceRepository } from "@/lib/windows-service-devices";
import { companyParserCheckResults, type CompanyParserCheckResult } from "@/lib/windows-service-company-dispatch";
import { isCompanyParserCheckEvidenceReady, parseCompanyParserCheckEvidence } from "@/lib/windows-service-company-check";

export const runtime = "nodejs";
const headers = { "cache-control": "private, no-store" };

export async function POST(request: Request) {
  const authentication = await authenticateWindowsServiceDevice(request);
  if ("response" in authentication) return authentication.response;
  const { actor } = authentication;
  try {
    const report = actor.companyParser ? (await request.json().catch(() => null))?.companyCheck : null;
    const evidence = report && typeof report.id === "string" && /^[0-9a-f-]{36}$/u.test(report.id)
      ? parseCompanyParserCheckEvidence(report.evidence, report.id) : null;
    const resultReady = evidence !== null && isCompanyParserCheckEvidenceReady(evidence);
    const check = report && typeof report.id === "string" && /^[0-9a-f-]{36}$/u.test(report.id) && evidence &&
      companyParserCheckResults.includes(report.result as CompanyParserCheckResult) &&
      ((report.result === "ready") === resultReady)
      ? { id: String(report.id), result: report.result as CompanyParserCheckResult, evidence } : undefined;
    if (report && !check) return NextResponse.json({ error: "WINDOWS_SERVICE_COMPANY_PARSER_CHECK_RESULT_INVALID" },
      { status: 422, headers });
    const device = await new WindowsServiceDeviceRepository(getAsyncDatabaseClient()).heartbeat({
      credentialHash: actor.credentialHash,
      deviceId: actor.deviceId,
      companyId: actor.companyId,
      instanceId: actor.instanceId!, check
    });
    return NextResponse.json({ ok: true, lastSeenAt: device.lastSeenAt,
      ...(actor.companyParser ? { companyCheckId: device.pendingCompanyCheckId } : {}) }, { headers });
  } catch (error) { return windowsServiceDeviceErrorResponse(error); }
}
