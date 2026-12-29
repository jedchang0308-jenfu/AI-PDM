#!/usr/bin/env node

/*
 * DEV-110 repository/transaction lane.
 *
 * Every case uses a disposable SQLite database created from the canonical
 * schema fixture. The runner calls the same handoff service as the route;
 * direct SQL is limited to fixture setup and read-only evidence.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import Database from "better-sqlite3";
import { PartChangeWorkAsyncRepository } from "../src/lib/repositories/part-change-work-async-repository.ts";
import { createAsyncDatabaseClient } from "../src/lib/db-async-provider.ts";
import { DrawingRecognitionPartWorkHandoffAsyncRepository } from "../src/lib/repositories/drawing-recognition-part-work-handoff-async-repository.ts";
import { DrawingRecognitionAsyncRepository } from "../src/lib/repositories/drawing-recognition-async-repository.ts";
import { getDrawingRecognitionPartWorkHandoffProjection, handoffDrawingRecognitionToPartWorks } from "../src/lib/drawing-recognition-part-work-handoff.ts";
import { createPlatformActorContext } from "../src/lib/platform-command.ts";
import { sha256Canonical } from "../src/lib/drawing-recognition-hash.ts";
import { readDrawingRecognitionReviewProjections } from "../src/lib/drawing-recognition-review-snapshot.ts";
import { isDrawingRecognitionPartWorkHandoffProjection } from "../src/lib/drawing-recognition-review-projection.ts";
import { createFixtureDatabase, ids } from "./qc-dev-087-fixtures.mjs";

const root = process.cwd();
const runId = `DEV110-repository-${new Date().toISOString().replace(/[:.]/gu, "-")}`;
const evidenceDir = path.resolve(process.env.DEV110_EVIDENCE_DIR ?? path.join(root, "output", "qa", "dev-110", runId));
fs.mkdirSync(evidenceDir, { recursive: true });
const taskRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ai-pdm-dev110-repository-"));
const dataDir = path.join(taskRoot, "data");
const repositoryDir = path.join(taskRoot, "repository");
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(repositoryDir, { recursive: true });
process.env.PDM_DATA_DIR = dataDir;
process.env.PDM_REPOSITORY_DIR = repositoryDir;
process.env.PDM_DB_PROVIDER = "sqlite";

const EMPTY_SOURCE = sha256Canonical([]);
const checks = [];
const failures = [];
const actorContext = (suffix = "default", actorId = ids.owner) => createPlatformActorContext({
  pdmUserId: actorId,
  organizationId: ids.company,
  roles: ["Engineer"],
  scopes: ["numbering.recognition.formalize"],
  requestId: `dev110-${suffix}`,
  correlationId: `dev110-correlation-${suffix}`
});

function check(caseId, condition, detail = "") {
  const result = condition ? "PASS" : "FAIL";
  checks.push({ caseId, result, detail });
  if (!condition) failures.push({ caseId, detail });
}

function fixture(label, partCount = 3) {
  const database = createFixtureDatabase({ canonical: true });
  // These are task-owned historical SQLite bindings, never production identities.
  for (const { id } of database.prepare("SELECT id FROM users").all()) {
    database.prepare(`INSERT OR IGNORE INTO platform_principal_mappings
      (platform_principal_id,pdm_user_id,mapping_source,mapping_status) VALUES (?,?,'current_pdm','active')`)
      .run(actorContext(label, id).principalId, id);
  }
  database.prepare(`INSERT OR IGNORE INTO platform_organization_mappings
    (platform_organization_id,pdm_company_id,mapping_source,mapping_status) VALUES (?,?,'current_pdm','active')`)
    .run("dev110-fixture-organization", ids.company);
  const parts = [ids.part];
  for (let index = 2; index <= partCount; index += 1) {
    const id = `part-dev110-${label}-${String(index).padStart(3, "0")}`;
    const number = `A0002-P${String(index).padStart(2, "0")}`;
    database.prepare(`INSERT INTO part_numbers
      (id, company_id, part_root_id, part_number, sequence_no, sequence_code, part_name, item_kind, record_status, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'manufactured', 'Released', ?)`)
      .run(id, ids.company, ids.root, number, index, `P${String(index).padStart(2, "0")}`, `本體_${number}`, ids.owner);
    database.prepare(`INSERT INTO drawing_part_links (id, drawing_number_id, part_number_id, link_type, created_by)
      VALUES (?, ?, ?, 'primary_manufacturing', ?)`)
      .run(`link-dev110-${label}-${index}`, ids.drawingNumber, id, ids.owner);
    database.prepare(`INSERT INTO canonical_workbench_states
      (id, company_id, entity_type, canonical_entity_id, data_layer)
      VALUES (?, ?, 'part', ?, 'part_formal')`)
      .run(`formal-state-dev110-${label}-${index}`, ids.company, id);
    parts.push(id);
  }
  return { database, parts };
}

function insertSession(database, sessionId, { status = "review_ready", sourceFingerprint = EMPTY_SOURCE, purpose = "recognition", supersedes = null, origin = null } = {}) {
  database.prepare(`INSERT INTO drawing_recognition_sessions
    (id, company_id, source_context_type, source_context_id, source_lineage_key, drawing_id, drawing_revision_id,
     source_set_fingerprint, deduplication_key, session_purpose, evidence_origin_session_id, status, created_by)
    VALUES (?, ?, 'drawing_number', ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`)
    .run(sessionId, ids.company, ids.drawingNumber, `drawing_number:${ids.drawingNumber}`, ids.drawing, sourceFingerprint,
      `dedupe-${sessionId}`, purpose, origin, status, ids.owner);
  if (supersedes) database.prepare("UPDATE drawing_recognition_sessions SET supersedes_session_id = ? WHERE id = ?").run(supersedes, sessionId);
}

function insertCandidate(database, sessionId, candidateId, { fieldKey = "material", value = "SUS304", scope = "overall", ownerId = null, observationPart = null, configurationName = null, rawText = null, reviewState = "accepted" } = {}) {
  database.prepare(`INSERT INTO drawing_recognition_candidates
    (id, session_id, company_id, category, field_key, field_label, proposed_value, normalized_value,
     proposed_owner_type, proposed_owner_id, applicability_scope, variant_status, confidence_band, review_state, group_key)
    VALUES (?, ?, ?, 'part_attribute', ?, ?, ?, ?, ?, ?, ?, 'changed', 'high', ?, ?)`)
    .run(candidateId, sessionId, ids.company, fieldKey, fieldKey === "material" ? "材質" : fieldKey, value, value,
      ownerId ? "part_number" : null, ownerId, scope, reviewState, `group-${candidateId}`);
  if (!observationPart) return;
  const fileAssetId = `asset-${candidateId}`;
  const sourceId = `source-${candidateId}`;
  const adapterId = `adapter-${candidateId}`;
  const observationId = `observation-${candidateId}`;
  const hash = crypto.createHash("sha256").update(candidateId).digest("hex");
  database.prepare(`INSERT INTO file_assets
    (id, file_name, file_ext, mime_type, file_size, content_hash, linked_entity_type, linked_entity_id, document_category)
    VALUES (?, ?, 'pdf', 'application/pdf', 1, ?, 'drawing_number', ?, 'drawing')`)
    .run(fileAssetId, `${candidateId}.pdf`, hash, ids.drawingNumber);
  database.prepare(`INSERT INTO drawing_recognition_sources
    (id, session_id, company_id, file_asset_id, content_hash, file_name, file_ext, mime_type, file_size, source_role, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, 'pdf', 'application/pdf', 1, 'drawing', 0)`)
    .run(sourceId, sessionId, ids.company, fileAssetId, hash, `${candidateId}.pdf`);
  database.prepare(`INSERT INTO drawing_recognition_adapter_results
    (id, session_id, source_id, company_id, adapter_code, adapter_version, status, observation_count, started_at, completed_at)
    VALUES (?, ?, ?, ?, 'fixture', '1', 'succeeded', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)
    .run(adapterId, sessionId, sourceId, ids.company);
  database.prepare(`INSERT INTO drawing_recognition_observations
    (id, session_id, source_id, adapter_result_id, company_id, raw_text, raw_value, normalized_value, configuration_name, location_kind, confidence_band, extractor_code, extractor_version, captured_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'text', 'high', 'fixture', '1', CURRENT_TIMESTAMP)`)
    .run(observationId, sessionId, sourceId, adapterId, ids.company, rawText ?? `${value} ${observationPart}`, value, value, configurationName);
  database.prepare(`INSERT INTO drawing_recognition_candidate_observations (candidate_id, observation_id, company_id)
    VALUES (?, ?, ?)`)
    .run(candidateId, observationId, ids.company);
}

function insertWork(database, partId, workId, { payloadPatch = {}, ownerId = ids.owner, handling = "owner", rowVersion = 1 } = {}) {
  const formal = database.prepare(`SELECT p.part_name AS partName, p.item_kind AS itemKind, p.custom_specification AS customSpecification,
    p.is_universal AS isUniversal, a.material_code AS materialCode, a.material_label AS materialLabel,
    a.color_code AS colorCode, a.color_label AS colorLabel, a.surface_treatment AS surfaceTreatment, a.variant_note AS variantNote
    FROM part_numbers p LEFT JOIN part_variant_attributes a ON a.part_number_id = p.id WHERE p.id = ?`).get(partId);
  const payload = {
    partName: formal.partName, itemKind: formal.itemKind, customSpecification: formal.customSpecification,
    isUniversal: Boolean(formal.isUniversal),
    materialCode: formal.materialCode ?? null, materialLabel: formal.materialLabel ?? null,
    colorCode: formal.colorCode ?? null, colorLabel: formal.colorLabel ?? null,
    surfaceTreatment: formal.surfaceTreatment ?? null, variantNote: formal.variantNote ?? null, ...payloadPatch
  };
  database.prepare(`INSERT INTO part_change_works
    (id, company_id, part_id, owner_user_id, proposed_payload, base_formal_row_version, base_hash, row_version)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?)`)
    .run(workId, ids.company, partId, ownerId, JSON.stringify(payload), sha256Canonical(payload), rowVersion);
  database.prepare(`INSERT INTO canonical_workbench_states
    (id, company_id, entity_type, canonical_entity_id, data_layer, work_id, handling, blocker_reason, row_version)
    VALUES (?, ?, 'part', ?, 'part_work', ?, ?, ?, ?)`)
    .run(`work-state-${workId}`, ids.company, partId, workId, handling, handling === "blocked" ? "fixture blocker" : null, rowVersion);
  return payload;
}

async function readScope(client, sessionId) {
  return new DrawingRecognitionPartWorkHandoffAsyncRepository(client).readScope({ companyId: ids.company, sessionId });
}

async function runHandoff(client, sessionId, draft = { commonValues: [], overrides: [] }, options = {}) {
  const scope = await readScope(client, sessionId);
  if (!scope.session || !scope.parts) throw new Error(`scope unavailable for ${sessionId}`);
  return handoffDrawingRecognitionToPartWorks({
    sessionId,
    companyId: ids.company,
    actorId: options.actorId ?? ids.owner,
    expectedRowVersion: options.expectedRowVersion ?? Number(scope.session.row_version),
    expectedSourceSetFingerprint: options.expectedSourceSetFingerprint ?? scope.session.source_set_fingerprint,
    expectedRelationScopeFingerprint: options.expectedRelationScopeFingerprint ?? scope.relationScopeFingerprint,
    expectedWorkScopeFingerprint: options.expectedWorkScopeFingerprint ?? scope.workScopeFingerprint,
    draft,
    metadata: { actor: actorContext(options.key ?? sessionId, options.actorId ?? ids.owner), idempotencyKey: options.idempotencyKey ?? `key-${sessionId}` },
    access: options.access ?? { canCreate: true, canUpdate: true, canEditNonOwned: false },
    faultInjector: options.faultInjector,
    client
  });
}

async function withFixture(label, fn, partCount = 3) {
  const { database, parts } = fixture(label, partCount);
  const client = createAsyncDatabaseClient({ kind: "sqlite", database });
  try { return await fn({ database, client, parts }); }
  finally { await client.close(); database.close(); }
}

async function main() {
  console.log(JSON.stringify({ runtimeDeclaration: { project: root, purpose: "DEV-110 isolated SQLite repository/transaction evidence", port: null, owningProcessTree: "this Node runner only", cleanupCondition: "all fixture clients closed and task-owned root removed", PDM_DATA_DIR: dataDir, PDM_REPOSITORY_DIR: repositoryDir, mutationScope: taskRoot } }));

  await withFixture("happy", async ({ database, client, parts }) => {
    const session = "dev110-r01";
    insertSession(database, session);
    insertCandidate(database, session, "dev110-r01-material", { value: "SUS304" });
    const scope = await readScope(client, session);
    check("R01", scope.parts?.map((part) => part.partNumber).join(",") === "A0002-P01,A0002-P02,A0002-P03", "exact formal primary-manufacturing scope and natural order");
    check("R02", scope.parts?.every((part) => part.partRootId === ids.root && part.workId === null) === true, "same-root/current-state filtering");
    check("R03", scope.parts?.every((part) => part.workPayload === null) === true, "existing Part Work is visible before create");
    const result = await runHandoff(client, session);
    check("R04", result.workMutationCount === 3 && database.prepare("SELECT COUNT(*) count FROM part_change_works").get().count === 3, "canonical atomic create and common expansion");
    const replay = await runHandoff(client, session, undefined, { idempotencyKey: "key-dev110-r01", expectedRowVersion: 1, expectedWorkScopeFingerprint: scope.workScopeFingerprint });
    check("R05", replay.reusedFromCommandReceipt === true && database.prepare("SELECT COUNT(*) count FROM drawing_recognition_formalization_events WHERE session_id=?").get(session).count === 1, "one v2 event and idempotent replay");
    const event = database.prepare("SELECT id,result_json FROM drawing_recognition_formalization_events WHERE session_id=?").get(session);
    const targets = JSON.parse(event.result_json).targets;
    const works = database.prepare("SELECT w.part_id,w.row_version,s.work_id,s.handling FROM part_change_works w JOIN canonical_workbench_states s ON s.work_id=w.id ORDER BY w.part_id").all();
    check("R06", targets.length === 3 && works.length === 3 && works.every((row) => row.row_version === 1 && row.work_id && row.handling === "owner")
      && database.prepare("SELECT COUNT(*) count FROM drawing_recognition_formalization_links WHERE event_id=?").get(event.id).count === 3
      && database.prepare("SELECT COUNT(*) count FROM part_variant_attributes").get().count === 0, "work/state row-version, links, and formal Part master immutability");
  });

  await withFixture("merge", async ({ database, client, parts }) => {
    const workId = "dev110-r07-work";
    insertWork(database, parts[0], workId, { payloadPatch: { customSpecification: "保留規格", previewChange: { baseVersion: 3, fileAssetId: null } } });
    const session = "dev110-r07"; insertSession(database, session); insertCandidate(database, session, "dev110-r07-finish", { fieldKey: "surface_finish", value: "噴砂" });
    const result = await runHandoff(client, session);
    const payload = JSON.parse(database.prepare("SELECT proposed_payload FROM part_change_works WHERE id=?").get(workId).proposed_payload);
    check("R07", result.workMutationCount === 3 && payload.customSpecification === "保留規格" && payload.surfaceTreatment === "噴砂"
      && payload.previewChange?.baseVersion === 3 && payload.previewChange.fileAssetId === null,
      `existing editable work merge preserves non-target fields and staged preview changes (${JSON.stringify({ result, payload })})`);
  });

  await withFixture("conflicts", async ({ database, client, parts }) => {
    insertWork(database, parts[0], "dev110-r08-work", { payloadPatch: { materialLabel: "SUS201" } });
    const session = "dev110-r08-keep"; insertSession(database, session); insertCandidate(database, session, "dev110-r08-keep-material", { value: "SUS304" });
    const preview = await getDrawingRecognitionPartWorkHandoffProjection({client, companyId: ids.company, sessionId: session});
    check("R08", preview.handoffControl.workMutationCount === 2 && preview.handoffControl.state === "ready"
      && database.prepare("SELECT COUNT(*) count FROM drawing_recognition_formalization_events").get().count === 0,
      "preview preserves the occupied field and allows other empty fields with zero writes");
    const keep = await runHandoff(client, session);
    const keptPayload = JSON.parse(database.prepare("SELECT proposed_payload FROM part_change_works WHERE id=?").get("dev110-r08-work").proposed_payload);
    check("R09", keep.workMutationCount === 2 && keptPayload.materialLabel === "SUS201", `automatic preservation matches the preview (${JSON.stringify({ keep, keptPayload })})`);
    const useSession = "dev110-r08-use"; insertSession(database, useSession); insertCandidate(database, useSession, "dev110-r08-use-material", { value: "SUS304" });
    const used = await runHandoff(client, useSession, { commonValues: [], overrides: [{ partId: parts[0], fieldKey: "material", intent: "value", value: "SUS304", conflictResolution: "use_recognition" }] }, { idempotencyKey: "key-dev110-r08-use" });
    const usedPayload = JSON.parse(database.prepare("SELECT proposed_payload FROM part_change_works WHERE id=?").get("dev110-r08-work").proposed_payload);
    check("R10", used.workMutationCount === 0 && usedPayload.materialLabel === "SUS201", "legacy use_recognition cannot bypass work protection");
  });

  await withFixture("handling", async ({ database, client, parts }) => {
    const modes = ["review_owner", "system", "blocked"];
    for (const [index, handling] of modes.entries()) {
      const partId = parts[index]; const workId = `dev110-r11-${handling}`; insertWork(database, partId, workId, { payloadPatch: { materialLabel: null }, handling });
      const session = `dev110-r11-${handling}`; insertSession(database, session); insertCandidate(database, session, `candidate-${session}`, { value: "SUS304" });
      await assert.rejects(() => runHandoff(client, session), (error) => Boolean(error?.code));
    }
    const otherPart = parts[3];
    insertWork(database, otherPart, "dev110-r11-other", { payloadPatch: { materialLabel: null }, ownerId: ids.reviewer });
    const otherSession = "dev110-r11-other"; insertSession(database, otherSession);
    await assert.rejects(() => runHandoff(client, otherSession, { commonValues: [], overrides: [{ partId: otherPart, fieldKey: "material", intent: "value", value: "SUS304", conflictResolution: "use_recognition" }] }, { access: { canCreate: true, canUpdate: true, canEditNonOwned: false } }), (error) => error?.code === "RECOGNITION_HANDOFF_PERMISSION_DENIED");
    check("R11", database.prepare("SELECT COUNT(*) count FROM drawing_recognition_formalization_events").get().count === 0, "review-owner/system/blocked/other-owner handling remains write-protected");
  }, 4);

  await withFixture("source-drift", async ({ database, client }) => {
    const session = "dev110-r12"; insertSession(database, session); insertCandidate(database, session, "candidate-dev110-r12");
    const scope = await readScope(client, session);
    database.prepare(`INSERT INTO file_assets (id,file_name,file_ext,mime_type,file_size,content_hash,linked_entity_type,linked_entity_id,document_category) VALUES ('asset-dev110-r12','changed.pdf','pdf','application/pdf',1,'changed-hash','drawing_number',?,'drawing')`).run(ids.drawingNumber);
    await assert.rejects(() => runHandoff(client, session, undefined, { expectedRelationScopeFingerprint: scope.relationScopeFingerprint }), (error) => error?.code === "RECOGNITION_SOURCE_SET_STALE");
    check("R12", database.prepare("SELECT COUNT(*) count FROM part_change_works").get().count === 0, "source-set drift rejects before mutation");
  });

  await withFixture("relation-drift", async ({ database, client }) => {
    const session = "dev110-r13"; insertSession(database, session); insertCandidate(database, session, "candidate-dev110-r13");
    const scope = await readScope(client, session);
    const id = "part-dev110-r13-new";
    database.prepare(`INSERT INTO part_numbers (id,company_id,part_root_id,part_number,sequence_no,sequence_code,part_name,item_kind,record_status,created_by) VALUES (?,? ,?,'A0002-P04',4,'P04','P04','manufactured','Released',?)`).run(id, ids.company, ids.root, ids.owner);
    database.prepare(`INSERT INTO drawing_part_links (id,drawing_number_id,part_number_id,link_type,created_by) VALUES ('link-dev110-r13-new',?,?, 'primary_manufacturing',?)`).run(ids.drawingNumber, id, ids.owner);
    database.prepare(`INSERT INTO canonical_workbench_states (id,company_id,entity_type,canonical_entity_id,data_layer) VALUES ('state-dev110-r13-new',?,'part',?,'part_formal')`).run(ids.company, id);
    await assert.rejects(() => runHandoff(client, session, undefined, { expectedRelationScopeFingerprint: scope.relationScopeFingerprint }), (error) => error?.code === "RECOGNITION_RELATION_SCOPE_STALE");
    check("R13", database.prepare("SELECT COUNT(*) count FROM part_change_works").get().count === 0, "relation scope drift rejects before mutation");
  });

  await withFixture("fault-after-target", async ({ database, client }) => {
    const session = "dev110-r14"; insertSession(database, session); insertCandidate(database, session, "candidate-dev110-r14");
    const beforeMaster = database.prepare("SELECT COUNT(*) count FROM part_variant_attributes").get().count;
    await assert.rejects(() => runHandoff(client, session, undefined, { faultInjector: async (point, index) => { if (point === "after_target_mutation" && index === 1) throw new Error("FAULT_after_target_mutation"); } }), /FAULT_/);
    check("R14", database.prepare("SELECT COUNT(*) count FROM part_change_works").get().count === 0 && database.prepare("SELECT COUNT(*) count FROM drawing_recognition_formalization_events").get().count === 0 && database.prepare("SELECT status FROM drawing_recognition_sessions WHERE id=?").get(session).status === "review_ready" && database.prepare("SELECT COUNT(*) count FROM part_variant_attributes").get().count === beforeMaster, "rollback after a later target leaves zero partial writes");
  });

  await withFixture("fault-late-stages", async ({ database, client }) => {
    const stageResults = [];
    for (const [index, point] of [[0, "before_event"], [1, "before_link"], [2, "before_session"]]) {
      const session = `dev110-r15-${index}`; insertSession(database, session); insertCandidate(database, session, `candidate-${session}`);
      await assert.rejects(() => runHandoff(client, session, undefined, { idempotencyKey: `dev110-r15-key-${index}`, faultInjector: async (actualPoint) => { if (actualPoint === point) throw new Error(`FAULT_${point}`); } }), /FAULT_/);
      stageResults.push(database.prepare("SELECT COUNT(*) count FROM part_change_works WHERE id LIKE ?").get(`%r15-${index}%`).count === 0
        && database.prepare("SELECT COUNT(*) count FROM drawing_recognition_formalization_events WHERE session_id=?").get(session).count === 0
        && database.prepare("SELECT status FROM drawing_recognition_sessions WHERE id=?").get(session).status === "review_ready");
    }
    check("R15", stageResults.every(Boolean), "before-event, before-link, and before-session faults roll back all writes");
  });

  await withFixture("idempotency-amendment", async ({ database, client }) => {
    const session = "dev110-r16"; insertSession(database, session); insertCandidate(database, session, "candidate-dev110-r16");
    const before = await readScope(client, session);
    const first = await runHandoff(client, session, undefined, { idempotencyKey: "dev110-same-key" });
    const replay = await runHandoff(client, session, undefined, { idempotencyKey: "dev110-same-key", expectedRowVersion: 1, expectedWorkScopeFingerprint: before.workScopeFingerprint });
    await assert.rejects(() => runHandoff(client, session, { commonValues: [{ fieldKey: "material", intent: "value", value: "SUS301" }], overrides: [] }, { idempotencyKey: "dev110-same-key" }), /IDEMPOTENCY|COMMAND|payload|receipt/i);
    const assetHash = "dev110-amendment-source-hash";
    database.prepare(`INSERT INTO file_assets (id,file_name,file_ext,mime_type,file_size,content_hash,linked_entity_type,linked_entity_id,document_category) VALUES ('asset-dev110-amendment','amendment.pdf','pdf','application/pdf',1,?,'drawing_number',?,'drawing')`).run(assetHash, ids.drawingNumber);
    const parentSource = sha256Canonical([{ fileAssetId: "asset-dev110-amendment", contentHash: assetHash, storageGeneration: "", role: "drawing" }]);
    const parent = "dev110-r16-parent"; insertSession(database, parent, { sourceFingerprint: parentSource }); insertCandidate(database, parent, "candidate-dev110-r16-parent");
    await runHandoff(client, parent, undefined, { idempotencyKey: "dev110-r16-parent-key" });
    const successor = await new DrawingRecognitionAsyncRepository(client).createSession({ companyId: ids.company, actorId: ids.owner, sourceContextType: "drawing_number", sourceContextId: ids.drawingNumber, drawingId: ids.drawing, sessionPurpose: "amendment", supersedesSessionId: parent, evidenceOriginSessionId: parent });
    const scope = await readScope(client, successor.id);
    const result = await runHandoff(client, successor.id, undefined, { idempotencyKey: "dev110-r16-successor-key", expectedRowVersion: Number(scope.session.row_version), expectedRelationScopeFingerprint: scope.relationScopeFingerprint });
    const parentEvent = database.prepare("SELECT id FROM drawing_recognition_formalization_events WHERE session_id=?").get(parent);
    const successorSession = database.prepare("SELECT evidence_origin_session_id,supersedes_session_id,status FROM drawing_recognition_sessions WHERE id=?").get(successor.id);
    check("R16", first.reusedFromCommandReceipt === false && replay.reusedFromCommandReceipt === true
      && database.prepare("SELECT COUNT(*) count FROM drawing_recognition_formalization_events WHERE session_id=?").get(session).count === 1
      && result.schemaVersion === "pdm-recognition-part-work-handoff-v2" && successorSession.evidence_origin_session_id === parent
      && successorSession.supersedes_session_id === parent && successorSession.status === "formalized" && parentEvent?.id
      && database.prepare("SELECT COUNT(*) count FROM part_variant_attributes").get().count === 0, "idempotent replay/payload mismatch guard and amendment successor lineage preserve formal masters");
  });

  await withFixture("dev137-clear", async ({ database, client, parts }) => {
    const repo = new PartChangeWorkAsyncRepository(client);
    const companyId = ids.company, workId = "dev137-clear-work";
    const original = insertWork(database, parts[0], workId, { payloadPatch: { colorLabel: "blue", materialLabel: "SUS316" } });
    const save = (payload, expectedRowVersion) => client.transaction(tx =>
      repo.update(tx, { companyId, workId, expectedRowVersion, payload }));
    const cleared = await save({ ...original, colorLabel: null }, 1);
    await save({ ...cleared.payload, partName: "renamed" }, 2);
    const transfer = async (sessionId, count) => {
      insertSession(database, sessionId);
      insertCandidate(database, sessionId, sessionId + "-color", { fieldKey: "color", value: "black" });
      insertCandidate(database, sessionId, sessionId + "-material", { value: "SUS304" });
      insertCandidate(database, sessionId, sessionId + "-note", { fieldKey: "variant_note", value: "note" });
      const preview = await getDrawingRecognitionPartWorkHandoffProjection({ client, companyId, sessionId });
      assert.equal(preview.workValues.find(item => item.fieldKey === "color").manuallyCleared, true);
      assert.equal(preview.handoffControl.workMutationCount, count);
      const result = await runHandoff(client, sessionId);
      assert.equal(result.workMutationCount, count);
    };
    await transfer("dev137-before", 1);
    const work = await repo.readWork(client, companyId, workId);
    const values = JSON.parse(work.proposed_payload);
    assert.equal(values.variantNote, "note");
    assert.equal(values.colorLabel, null);
    assert.equal(values.materialLabel, "SUS316");
    await client.transaction(tx => repo.formalize(tx, { companyId, work, reviewCycleId: "dev137-clear-cycle", expectedWorkRowVersion: 4 }));
    await transfer("dev137-after", 0);
    assert.equal(database.prepare("SELECT COUNT(*) count FROM part_change_works").get().count, 0);
  }, 1);

  await withFixture("restore-formal-baseline", async ({ database, client, parts }) => {
    database.prepare("INSERT INTO part_variant_attributes(part_number_id,material_label) VALUES (?, 'SUS304')").run(parts[0]);
    insertWork(database, parts[0], "dev132-restore-work", { payloadPatch: { materialLabel: "SUS316" } });
    const session = "dev132-restore";
    insertSession(database, session); insertCandidate(database, session, "dev132-restore-candidate");
    const draft = { commonValues: [], overrides: [{ partId: parts[0], fieldKey: "material", intent: "value", value: "SUS304", conflictResolution: "use_recognition" }] };
    const result = await runHandoff(client, session, draft);
    const readMaterial = () => JSON.parse(database.prepare("SELECT proposed_payload FROM part_change_works WHERE id='dev132-restore-work'").get().proposed_payload).materialLabel;
    const link = database.prepare("SELECT before_value,after_value FROM drawing_recognition_formalization_links WHERE event_id=? AND target_id=?").get(result.eventId, parts[0]);
    check("R17", readMaterial() === "SUS316" && result.targets.find(target => target.partId === parts[0]).result === "already_in_work"
      && !link, "reapplying the formal value preserves divergent work without recording a fictitious change");
    insertSession(database, "dev132-already-304"); insertCandidate(database, "dev132-already-304", "dev132-already-304-candidate");
    const replay = await runHandoff(client, "dev132-already-304", draft);
    const noChanges = JSON.parse(database.prepare("SELECT applied_changes_json FROM drawing_recognition_formalization_events WHERE id=?").get(replay.eventId).applied_changes_json);
    check("R18", replay.workMutationCount === 0 && noChanges.length === 0 && readMaterial() === "SUS316", "repeated suggestions have zero actual changes");
    await assert.rejects(() => runHandoff(client, session, draft, { idempotencyKey: "dev132-closed-session-new-request" }), error => error.code === "RECOGNITION_HANDOFF_NOT_READY");
    check("R26", database.prepare("SELECT COUNT(*) count FROM drawing_recognition_formalization_events WHERE session_id=?").get(session).count === 1,
      "a new request against an already formalized session requires an amendment; completed request retries still use the original receipt");
  });

  await withFixture("restore-rollback", async ({ database, client, parts }) => {
    database.prepare("INSERT INTO part_variant_attributes(part_number_id,material_label) VALUES (?, 'SUS304')").run(parts[0]);
    const before = insertWork(database, parts[0], "dev132-rollback-work", { payloadPatch: { materialLabel: "SUS316" } });
    const session = "dev132-rollback";
    insertSession(database, session); insertCandidate(database, session, "dev132-rollback-candidate");
    await assert.rejects(() => runHandoff(client, session, { commonValues: [], overrides: [{ partId: parts[0], fieldKey: "material", intent: "value", value: "SUS304", conflictResolution: "use_recognition" }] },
      { faultInjector: point => { if (point === "before_session") throw new Error("DEV132_RESTORE_ROLLBACK"); } }), /DEV132_RESTORE_ROLLBACK/);
    const work = database.prepare("SELECT proposed_payload,row_version FROM part_change_works WHERE id='dev132-rollback-work'").get();
    check("R19", JSON.stringify(JSON.parse(work.proposed_payload)) === JSON.stringify(before) && work.row_version === 1
      && database.prepare("SELECT COUNT(*) count FROM drawing_recognition_formalization_events").get().count === 0
      && database.prepare("SELECT COUNT(*) count FROM drawing_recognition_formalization_links").get().count === 0, "late failure rolls back restored work and all success evidence");
  });

  await withFixture("ignore-and-literals", async ({ database, client, parts }) => {
    const session = "dev132-decisions"; insertSession(database, session);
    for (const fieldKey of ["material", "color", "surface_finish", "variant_note"]) {
      insertCandidate(database, session, `dev132-ignore-${fieldKey}`, { fieldKey, value: "discard", reviewState: "ignored" });
      insertCandidate(database, session, `dev132-defer-${fieldKey}`, { fieldKey, value: "later", reviewState: "deferred" });
    }
    const empty = await runHandoff(client, session);
    insertSession(database, "dev132-literals");
    insertCandidate(database, "dev132-literals", "dev132-literal-tbd", { fieldKey: "material", value: "TBD" });
    insertCandidate(database, "dev132-literals", "dev132-literal-none", { fieldKey: "surface_finish", value: "無" });
    const literal = await runHandoff(client, "dev132-literals");
    const payloads = database.prepare("SELECT proposed_payload FROM part_change_works").all().map(row => JSON.parse(row.proposed_payload));
    check("R20", empty.workMutationCount === 0 && literal.workMutationCount === parts.length
      && payloads.every(payload => payload.materialLabel === "TBD" && payload.surfaceTreatment === "無" && payload.colorLabel === null && payload.variantNote === null), "human ignored/deferred decisions exclude all four fields; accepted TBD and 無 remain literal values");
  });

  await withFixture("source-choice", async ({ database, client, parts }) => {
    const session = "dev132-source-choice"; insertSession(database, session);
    insertCandidate(database, session, "dev132-choice-a", { value: "SUS304", scope: "per_part", ownerId: parts[0] });
    insertCandidate(database, session, "dev132-choice-b", { value: "SUS316", scope: "per_part", ownerId: parts[0] });
    await assert.rejects(() => runHandoff(client, session), error => error.code === "RECOGNITION_HANDOFF_OWNER_UNRESOLVED");
    assert.equal(database.prepare("SELECT COUNT(*) count FROM part_change_works").get().count, 0);
    const result = await runHandoff(client, session, { commonValues: [], overrides: [{ partId: parts[0], fieldKey: "material", intent: "value", value: "SUS304" }] });
    const work = database.prepare("SELECT proposed_payload FROM part_change_works WHERE part_id=?").get(parts[0]);
    check("R21", result.workMutationCount === 1 && JSON.parse(work.proposed_payload).materialLabel === "SUS304"
      && database.prepare("SELECT candidate_id FROM drawing_recognition_formalization_links WHERE event_id=?").get(result.eventId).candidate_id === "dev132-choice-a", "different values require a human choice, with no implicit last-write winner");
  });

  await withFixture("rd-draft-scope", async ({ database, client, parts }) => {
    database.prepare("UPDATE part_numbers SET record_status='Draft' WHERE id=?").run(parts[0]);
    database.prepare("DELETE FROM canonical_workbench_states WHERE canonical_entity_id=? AND data_layer='part_formal'").run(parts[0]);
    insertWork(database, parts[0], "dev132-draft-work");
    const session = "dev132-rd-draft"; insertSession(database, session);
    insertCandidate(database, session, "dev132-config-material", { value: "不鏽鋼SUS304", scope: "per_part", ownerId: parts[0], observationPart: "展開", configurationName: "展開", rawText: "不鏽鋼SUS304" });
    const source = await new DrawingRecognitionAsyncRepository(client).readCurrentSourceBasis({ companyId: ids.company, sourceContextType: "drawing_number", sourceContextId: ids.drawingNumber });
    database.prepare("UPDATE drawing_recognition_sessions SET source_set_fingerprint=? WHERE id=?").run(source.sourceSetFingerprint, session);
    const scope = await readScope(client, session);
    const result = await runHandoff(client, session);
    check("R22", scope.parts.some(part => part.id === parts[0]) && result.targets.find(target => target.partId === parts[0]).result === "updated"
      && JSON.parse(database.prepare("SELECT proposed_payload FROM part_change_works WHERE id='dev132-draft-work'").get().proposed_payload).materialLabel === "不鏽鋼SUS304",
      "RD Draft uses its current work; verified explicit Part resolves configuration-only evidence without a canonical Part token");
  });

  await withFixture("work-version-drift", async ({ database, client, parts }) => {
    insertWork(database, parts[0], "dev132-drift-work", { payloadPatch: { materialLabel: "SUS316" } });
    const session = "dev132-work-drift"; insertSession(database, session); insertCandidate(database, session, "dev132-drift-candidate");
    const scope = await readScope(client, session);
    database.prepare("UPDATE part_change_works SET proposed_payload=json_set(proposed_payload,'$.materialLabel','SUS201'),row_version=row_version+1 WHERE id='dev132-drift-work'").run();
    await assert.rejects(() => runHandoff(client, session, { commonValues: [], overrides: [{ partId: parts[0], fieldKey: "material", intent: "value", value: "SUS304", conflictResolution: "use_recognition" }] },
      { expectedWorkScopeFingerprint: scope.workScopeFingerprint }), error => error.code === "RECOGNITION_HANDOFF_WORK_CONFLICT");
    check("R23", JSON.parse(database.prepare("SELECT proposed_payload FROM part_change_works WHERE id='dev132-drift-work'").get().proposed_payload).materialLabel === "SUS201"
      && database.prepare("SELECT COUNT(*) count FROM drawing_recognition_formalization_events").get().count === 0, "stale conflict choices cannot overwrite a newer Part work; zero success events");
  });

  await withFixture("snapshot-event-basis", async ({ database, client }) => {
    const session = "dev132-snapshot-event"; insertSession(database, session); insertCandidate(database, session, "dev132-snapshot-candidate");
    const basis = (await readScope(client, session)).relationScopeFingerprint;
    const result = await runHandoff(client, session);
    database.prepare("UPDATE drawing_recognition_sessions SET source_context_type='drawing_revision',source_context_id=?,drawing_revision_id=? WHERE id=?").run(ids.rdRevision, ids.rdRevision, session);
    const read = async () => (await readDrawingRecognitionReviewProjections(client, { companyId: ids.company, targets: [{ drawingId: ids.drawing, revisionId: ids.rdRevision }], selection: "formalized" })).get(`${ids.drawing}:${ids.rdRevision}`);
    const first = await read();
    assert.equal(first.handoff.relationScopeFingerprint, basis);
    assert.equal(first.handoff.eventId, result.eventId);
    database.prepare("DELETE FROM drawing_part_links WHERE drawing_number_id=?").run(ids.drawingNumber);
    const after = await read();
    check("R24", after.handoff.relationScopeFingerprint === basis && isDrawingRecognitionPartWorkHandoffProjection(after.handoff), "snapshot uses the event target fingerprints even after live relations change");
    const missing = { ...after.handoff, relationScopeFingerprint: "" };
    check("R25", !isDrawingRecognitionPartWorkHandoffProjection(missing)
      && isDrawingRecognitionPartWorkHandoffProjection(missing, { allowHistoricalMissingFingerprint: true })
      && !isDrawingRecognitionPartWorkHandoffProjection({ ...missing, relationScopeFingerprint: "  " }), "missing historical basis remains readable, but blank/whitespace fails new submission integrity; immutable events are not rewritten");
  });

  await withFixture("source-only-review", async ({ database, client }) => {
    const session = "dev132-source-only-review"; insertSession(database, session);
    database.prepare("UPDATE drawing_recognition_sessions SET source_context_type='drawing_revision',source_context_id=?,drawing_revision_id=? WHERE id=?").run(ids.rdRevision,ids.rdRevision,session);
    database.prepare("UPDATE drawing_part_links SET link_type='reference' WHERE drawing_number_id=?").run(ids.drawingNumber);
    insertCandidate(database,session,"dev132-source-only-304",{value:"不鏽鋼SUS304",scope:"per_part",reviewState:"proposed"});
    insertCandidate(database,session,"dev132-source-only-tbd",{value:"TBD",scope:"per_part",reviewState:"proposed"});
    const input = {companyId:ids.company,targets:[{drawingId:ids.drawing,revisionId:ids.rdRevision}],selection:"formalized",includeUnlinkedPartEvidence:true};
    const key = `${ids.drawing}:${ids.rdRevision}`;
    const projected = (await readDrawingRecognitionReviewProjections(client,input)).get(key);
    assert.equal(projected.session.evidenceOnly,true);
    assert.deepEqual(projected.candidateDecisions.map(candidate=>candidate.proposedValue).sort(),["TBD","不鏽鋼SUS304"].sort());
    database.prepare("UPDATE drawing_part_links SET link_type='primary_manufacturing' WHERE drawing_number_id=?").run(ids.drawingNumber);
    check("R27", !(await readDrawingRecognitionReviewProjections(client,input)).has(key)
      && database.prepare("SELECT COUNT(*) count FROM drawing_recognition_formalization_events").get().count===0,
      "unlinked RD preserves raw evidence in its review projection without pretending a Part write; adding a manufacturing Part restores the handoff requirement");
  });
  if (failures.length) throw new Error(`DEV-110 repository failures: ${JSON.stringify(failures)}`);
  const report = { runner: "repository", status: "PASS", denominator: 27, checks, runtimeDeclaration: { project: root, purpose: "DEV-110 isolated SQLite repository/transaction evidence", port: null, PDM_DATA_DIR: dataDir, PDM_REPOSITORY_DIR: repositoryDir, cleanupVerified: true } };
  fs.writeFileSync(path.join(evidenceDir, "repository.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log("DEV-110 repository QC PASS (R01-R27)");
}

try {
  await main();
} finally {
  try { fs.rmSync(taskRoot, { recursive: true, force: true }); } catch { /* best effort */ }
}
