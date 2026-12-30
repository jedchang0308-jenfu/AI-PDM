import { resolveJenfuRoutePolicyFromRequest } from "@/lib/jenfu-route-permission-map";
import { principalSessionTokenFromRequest, principalRequestInput } from "@/lib/jenfu-principal-http";
import { withVerifiedJenfuPrincipalRequest, JenfuPrincipalRequestError } from "@/lib/jenfu-principal-request-guard";
import { evaluatePrincipalWorkspacePermissionsInSnapshot } from "@/lib/jenfu-principal-permission-service";
import { allowsStagingPartObsoleteDecision } from "@/lib/part-obsolete-scope";
import { AsyncNumberingRepository } from "@/lib/repositories/numbering-async-repository";
import { resolvePrincipalCompanyContextInSnapshot } from "@/lib/company-context";
import { requestedNumberingCompanyCodeFromRequest } from "@/lib/numbering-company-context";
import { isProductionNumberingLifecycleGateOpen } from "@/lib/production-slice";
import { validateNumberStateMutationRequest } from "@/lib/number-state-flow-api";

export function stagingObsoleteDecisionId(requestId: string, body: Record<string,unknown>) {
  const prefix = "legacy:legacy_numbering:";
  if (process.env.K_SERVICE !== "ai-pdm-stg" || !process.env.PDM_STG_PART_OBSOLETE_REQUEST ||
    !requestId.startsWith(prefix) || typeof body.impactFingerprint !== "string" ||
    typeof body.entityId !== "string" || typeof body.entityCode !== "string") return null;
  return requestId.slice(prefix.length);
}

function denied(code:string,status:number) {
  return Response.json({code},{status,headers:{"cache-control":"no-store"}});
}
export async function decideStagingObsolescence(request:Request, id:string, body:Record<string,unknown>) {
  const permissionCode = "approval.request.decide";
  const route = resolveJenfuRoutePolicyFromRequest(request, permissionCode, "approval_decision:registered");
  const token = principalSessionTokenFromRequest(request);
  if (!token) return denied("auth_session_invalid",401);
  if (!isProductionNumberingLifecycleGateOpen("formal-obsolete") || route?.scopeResolver !== "company" ||
    route.path !== "src/app/api/approvals/requests/[requestId]/decisions/route.ts" ||
    !/^[a-f0-9-]{36}$/.test(id)) return denied("obsolete_decision_unavailable",403);
  const invalid = validateNumberStateMutationRequest({request, requireIdempotency:true,
    idempotencyKey:request.headers.get("idempotency-key")});
  if (invalid) return invalid;
  const decision = body.decision;
  if (decision !== "approved" && decision !== "rejected") return denied("decision_invalid",400);
  try {
    return await withVerifiedJenfuPrincipalRequest(await principalRequestInput(token,request),async(client,verified)=>{
      const company = await resolvePrincipalCompanyContextInSnapshot(client, verified,
        requestedNumberingCompanyCodeFromRequest(request,body));
      if(company.response) return company.response;
      const companyId=company.company.companyId;
      const [access]=await evaluatePrincipalWorkspacePermissionsInSnapshot(client,verified,
        [{permissionKind:"action",permissionCode,resourceGroup:"part"}]);
      if (access?.principalId!==verified.session.principalId || typeof body.impactFingerprint!=="string" ||
        !allowsStagingPartObsoleteDecision(access,body.impactFingerprint)) return denied("obsolete_review_denied",403);
      const row=await client.queryOne<{requested_by:string;entity_id:string;payload_json:string|Record<string,unknown>}>(
        `SELECT requested_by, entity_id, payload_json FROM approval_requests
         WHERE company_id=:companyId AND id=:id AND request_type='numbering' AND request_status='pending'
           AND action_code='obsolete_part_number' AND entity_type='part_number' FOR UPDATE`,{companyId,id});
      if (!row || row.entity_id!==body.entityId || row.requested_by===verified.profile.pdmUserId)
        return denied("obsolete_review_mismatch",409);
      const payload=typeof row.payload_json==="string"? JSON.parse(row.payload_json):row.payload_json;
      if (payload.impactFingerprint!==body.impactFingerprint || payload.entityCode!==body.entityCode)
        return denied("obsolete_impact_changed",409);
      const repository=new AsyncNumberingRepository(client,undefined,undefined,undefined,verified);
      const result=await repository.decideNumberingApproval({companyId,approvalRequestId:id,decision,
        approverId:verified.profile.pdmUserId,approverRole:access.roleCode!});
      return Response.json({request:{id:result.id,status:result.requestStatus,entityId:result.entityId}});
    },{readOnly:false,isolationLevel:"serializable"});
  } catch(error) {
    if(error instanceof JenfuPrincipalRequestError) return denied(error.code,error.code==="principal_dependency_unavailable"?503:401);
    if(error instanceof Error && /^LIFE_OBSOLETE_[A-Z_]+$/.test(error.message)) return denied(error.message,409);
    return denied("obsolete_decision_unavailable",503);
  }
}
