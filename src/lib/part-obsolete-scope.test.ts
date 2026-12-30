import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { allowsStagingPartObsoleteRequest as allows, allowsStagingPartObsoleteDecision as review } from "./part-obsolete-scope";

const now = Date.UTC(2026,11,30);
const actor = { allowed:true, decisionCode:"allowed", principalId:"pilot", roleCode:"custom_"+"a".repeat(32),
  assignmentId:"assignment", publishedAssignmentVersion:54, permissionCode:"numbering.candidate.review.submit" };
const binding = createHash("sha256").update(JSON.stringify([actor.principalId, actor.roleCode])).digest("hex");
const impact = "b".repeat(64);
const grant = (duration:number) => [now,now+duration,54,impact,binding,createHash("sha256").update("reviewer").digest("hex")].join(":");
const env = { NODE_ENV:"test" as const, K_SERVICE:"ai-pdm-stg", PDM_DEPLOYMENT_ENV:"staging",
  GOOGLE_CLOUD_PROJECT:"jenfu-platform-nonprod", PDM_CLOUD_SQL_DATABASE:"jenfu_stg",
  PDM_STG_PART_HANDOFF_BINDINGS:binding, PDM_STG_PART_OBSOLETE_REQUEST:grant(1800000) };
it("binds the temporary request to the exact published engineering assignment and impact", () => {
  expect(allows(actor,impact,env,now)).toBe(true);
  for(const change of [{allowed:false},{platformSuperAdmin:true},{roleCode:"rd"},{roleCode:"custom_"+"b".repeat(32)},
    {principalId:"other"},{assignmentId:null},{publishedAssignmentVersion:55},{permissionCode:"numbering.workspace.update"}])
    expect(allows({...actor,...change},impact,env,now)).toBe(false);
  expect(allows(actor,"a".repeat(64),env,now)).toBe(false);
  expect(allows(null,impact,env,now)).toBe(false);
});
it("denies outside staging and after expiry or withdrawal", () => {
  for (const change of [{K_SERVICE:"ai-pdm-prod"},{PDM_DEPLOYMENT_ENV:"production"},
    {GOOGLE_CLOUD_PROJECT:"unknown"},{PDM_CLOUD_SQL_DATABASE:"jenfu_dev"},{PDM_STG_PART_HANDOFF_BINDINGS:""},
    {PDM_STG_PART_OBSOLETE_REQUEST:grant(1800001)},{PDM_STG_PART_OBSOLETE_REQUEST:""}])
    expect(allows(actor,impact,{...env,...change},now)).toBe(false);
  for(const at of [now-1,now+1800000])expect(allows(actor,impact,env,at)).toBe(false);
});
it("allows only the assigned independent reviewer for the same impact", () => {
  const reviewer = {...actor,principalId:"reviewer",roleCode:"custom_"+"b".repeat(32),permissionCode:"approval.request.decide"};
  expect(review(reviewer,impact,env,now)).toBe(true);
  expect(allows(reviewer,impact,env,now)).toBe(false);
  expect(review({...reviewer,principalId:actor.principalId},impact,env,now)).toBe(false);
  expect(review({...reviewer,allowed:false},impact,env,now)).toBe(false);
  expect(review(reviewer,"a".repeat(64),env,now)).toBe(false);
  expect(review(reviewer,impact,env,now+1800000)).toBe(false);
});
