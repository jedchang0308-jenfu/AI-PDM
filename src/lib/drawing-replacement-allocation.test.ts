import Database from "better-sqlite3";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createAsyncDatabaseClient, type AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { VerifiedPrincipalRequest } from "@/lib/jenfu-principal-request-guard";
import { NUMBERING_RULE_V3_ID } from "@/lib/numbering-identity";
import { allocateReplacement, estimateReplacements } from "./drawing-replacement-allocation";

const access = vi.hoisted(() => ({ create: true }));
vi.mock("@/lib/jenfu-principal-permission-service", () => ({
  evaluatePrincipalWorkspacePermissionsInSnapshot: (_: unknown, actor: VerifiedPrincipalRequest, permissions: { permissionCode: string }[]) =>
    permissions.map(({ permissionCode }) => ({ principalId: actor.session.principalId, permissionCode,
      allowed: permissionCode !== "numbering.create" || access.create }))
}));
const actor = { profile: { companyId: "company", pdmUserId: "user" }, session: { principalId: "principal" } } as VerifiedPrincipalRequest;
let db: Database.Database;
let client: AsyncDatabaseClient;

beforeEach(() => {
  access.create = true;
  db = new Database(":memory:");
  client = createAsyncDatabaseClient({ kind: "sqlite", database: db });
  db.exec(`
    CREATE TABLE drawings (id TEXT, company_id TEXT, formal_drawing_number_id TEXT, part_root_id TEXT);
    CREATE TABLE drawing_numbers (id TEXT,company_id TEXT,part_root_id TEXT);
    CREATE TABLE drawing_part_links (drawing_number_id TEXT,part_number_id TEXT,link_type TEXT);
    CREATE TABLE part_roots (id TEXT,company_id TEXT,root_code TEXT,rule_version_id TEXT,record_status TEXT,core_name TEXT,item_kind TEXT);
    CREATE TABLE part_numbers (id TEXT PRIMARY KEY,company_id TEXT,part_root_id TEXT,part_number TEXT UNIQUE,sequence_no INT,
      sequence_code TEXT,part_name TEXT,item_kind TEXT,structure_type TEXT,is_universal INT,custom_specification TEXT,series_code TEXT,
      record_status TEXT,universal_reason TEXT,rule_version_id TEXT,created_by TEXT,created_at TEXT,updated_at TEXT,cost INT);
    CREATE TABLE part_variant_attributes (id TEXT,part_number_id TEXT UNIQUE,material_code TEXT,material_label TEXT,color_code TEXT,
      color_label TEXT,surface_treatment TEXT,variant_note TEXT,updated_by TEXT);
    CREATE TABLE part_change_works(part_id TEXT, proposed_payload TEXT);
    CREATE TABLE part_number_drafts (company_id TEXT,reserved_part_number TEXT,status TEXT);
    CREATE TABLE number_candidate_reservations (company_id TEXT,draft_item_type TEXT,candidate_code TEXT,reservation_state TEXT);
    CREATE TABLE numbering_recovery_reservations (company_id TEXT,number_kind TEXT,number_value TEXT,reservation_status TEXT);
    CREATE TABLE numbering_sequences (company_id TEXT,sequence_key TEXT PRIMARY KEY,next_value INT,updated_at TEXT);
    CREATE TABLE audit_logs (id TEXT,actor_id TEXT,company_id TEXT,action TEXT,scope_kind TEXT,detail_json TEXT,created_at TEXT);
    CREATE TABLE pdm_workbench_aggregates (id TEXT,company_id TEXT,entity_type TEXT,canonical_entity_id TEXT,open_branch_count INT,row_version INT);
    CREATE TABLE canonical_workbench_states (id TEXT,company_id TEXT,entity_type TEXT,canonical_entity_id TEXT,data_layer TEXT,
      branch_id TEXT,revision_id TEXT,work_id TEXT,handling TEXT,row_version INT);
    INSERT INTO drawings VALUES ('drawing','company','number','root');
    INSERT INTO drawing_numbers VALUES ('number','company','root');
    INSERT INTO drawing_part_links VALUES ('number','one','primary_manufacturing'),('number','two','primary_manufacturing');
    INSERT INTO part_roots VALUES ('root','company','A0002','${NUMBERING_RULE_V3_ID}','Released','root name','manufactured');
    INSERT INTO part_numbers (id,company_id,part_root_id,part_number,sequence_no,part_name,item_kind,structure_type,is_universal,
      custom_specification,series_code,record_status,cost) VALUES
      ('one','company','root','A0002-P01',1,'first','manufactured','single_part',0,'first spec','1','Released',42),
      ('two','company','root','A0002-P02',2,'second','manufactured','single_part',0,NULL,'2','Active',55);
    INSERT INTO part_variant_attributes (id,part_number_id,material_label,color_label) VALUES
      ('a','one','SUS316','black'),('b','two','SUS304',NULL);
    INSERT INTO part_change_works VALUES ('two','{"materialLabel":"SUS316","colorLabel":"white"}');
  `);
});
afterEach(() => db.close());

it("estimates without reservation and uses actual allocation order while copying only the named formal source", async () => {
  expect(await estimateReplacements(client, "company", "drawing", 2)).toEqual(["A0002-P03", "A0002-P04"]);
  expect(db.prepare("SELECT * FROM numbering_sequences").all()).toEqual([]);
  db.exec("INSERT INTO part_number_drafts VALUES ('company','A0002-P03','draft')");
  const [second, first] = await client.transaction(async tx => [
    await allocateReplacement(tx, actor, "drawing", "two"), await allocateReplacement(tx, actor, "drawing", "one")
  ]);
  expect(second).toMatchObject({ number: "A0002-P04", sourceFields: { materialLabel: "SUS304", colorLabel: null } });
  expect(first).toMatchObject({ number: "A0002-P05", sourceFields: { materialLabel: "SUS316", colorLabel: "black" } });
  expect(db.prepare(`SELECT part_name, record_status, series_code, custom_specification, material_label, color_label, cost
    FROM part_numbers p JOIN part_variant_attributes a ON p.id=a.part_number_id WHERE p.id=?`).get(second.partId))
    .toEqual({ part_name: "second", record_status: "Draft", series_code: "2", custom_specification: null,
      material_label: "SUS304", color_label: null, cost: null });
  expect(db.prepare("SELECT * FROM drawing_part_links").all()).toHaveLength(2);
  expect(db.prepare("SELECT * FROM part_change_works").all()).toEqual([{ part_id: "two", proposed_payload: '{"materialLabel":"SUS316","colorLabel":"white"}' }]);
  expect(db.prepare("SELECT action FROM audit_logs").all()).toEqual(Array(2).fill({ action: "numbering.part_number.create" }));
  db.exec("UPDATE part_variant_attributes SET material_label='SUS410' WHERE part_number_id='two'");
  const next = await client.transaction(tx => allocateReplacement(tx, actor, "drawing", "two"));
  expect(next.sourceFields.materialLabel).toBe("SUS410");
  expect(db.prepare("SELECT material_label FROM part_variant_attributes WHERE part_number_id=?").get(second.partId)).toEqual({ material_label: "SUS304" });
});

it.each(["deny", "reference", "draft", "cross-company"])("rejects %s before allocation", async variant => {
  if (variant === "deny") access.create = false;
  if (variant === "reference") db.exec("UPDATE drawing_part_links SET link_type='reference'");
  if (variant === "draft") db.exec("UPDATE part_numbers SET record_status='Draft'");
  if (variant === "cross-company") db.exec("UPDATE drawings SET company_id='other'");
  await expect(client.transaction(tx => allocateReplacement(tx, actor, "drawing", "two")))
    .rejects.toMatchObject({ status: variant === "deny" ? 403 : 409 });
  expect(db.prepare("SELECT * FROM part_numbers").all()).toHaveLength(2);
});

it("rolls the new allocation and sequence back with a failed drawing save", async () => {
  await expect(client.transaction(async tx => {
    await allocateReplacement(tx, actor, "drawing", "one");
    throw new Error("drawing save failed");
  })).rejects.toThrow("drawing save failed");
  expect(db.prepare("SELECT * FROM part_numbers").all()).toHaveLength(2);
  expect(db.prepare("SELECT * FROM numbering_sequences").all()).toHaveLength(0);
  expect(db.prepare("SELECT * FROM audit_logs").all()).toHaveLength(0);
});
