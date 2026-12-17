import test from "node:test";
import assert from "node:assert/strict";
import { evaluateStorageSchemaTargetSafety as storage } from "./file-storage-schema-target-safety.mjs";
import { evaluateSupabaseTargetIdentity as shadow } from "./postgres-shadow-target-guard-utils.mjs";

for (const name of ["ProJED", "ProJED_TEST", "ProJet", "ProJet_TEST", "projet-test", "PROJET_PROD", "PROJED_PRODUCTION"]) {
  test(`reject protected name ${name}`, () => {
    assert.equal(storage({ targetName: name }).status, "unsafe_known_target");
    assert.equal(shadow("", { PDM_SUPABASE_TARGET_NAME: name }).safe, false);
  });
}
for (const ref of ["knodlkxqpcqyrtgwpdst", "fhisnnufoeulxqrchldf"]) {
  test(`reject protected ref ${ref} behind disposable name`, () => {
    const url = `postgresql://db.${ref}.supabase.co/test`;
    assert.equal(storage({ targetName: "ai_pdm_shadow", databaseUrl: url }).status, "unsafe_known_target");
    assert.equal(shadow(url, { PDM_SUPABASE_TARGET_NAME: "ai_pdm_shadow" }).safe, false);
  });
}
test("dedicated shadow names remain eligible for further checks", () => {
  assert.equal(storage({ targetName: "ai_pdm_shadow" }).safe, true);
  assert.equal(shadow("", { PDM_SUPABASE_TARGET_NAME: "ai_pdm_shadow" }).safe, true);
  assert.equal(storage({ targetName: "ai_pdm_production" }).safe, false);
});
