import { expect, it, vi } from "vitest";
import type { AsyncDatabaseClient } from "@/lib/db-async-provider";
import type { SqliteDatabase } from "@/lib/db-provider";
import { reconcileSldasmAssemblyEvidence, reconcileSldasmAssemblyEvidenceForDrawing,
  reconcileSldasmAssemblyEvidenceSync, reconcileSldasmAssemblyEvidenceForDrawingSync } from "./sldasm-assembly-evidence";

const evidence = { part_id: "part", part_company_id: "company", part_structure_type: "single_part",
  drawing_number_id: "drawing", drawing_company_id: "company", drawing_status: "Draft",
  link_type: "primary_manufacturing", drawing_is_primary: 1 };
const input = { companyId: "company", actorId: "editor", workId: "work", drawingNumberId: "drawing" };
it.each(["Draft", "NeedInfo", "Released", "Active", "Obsolete", "Merged"])(
  "keeps async work and drawing evidence within the %s content boundary", async part_record_status => {
    for (const apply of [reconcileSldasmAssemblyEvidence, reconcileSldasmAssemblyEvidenceForDrawing]) {
      const execute = vi.fn();
      const client = { kind: "postgres", query: vi.fn().mockResolvedValue([{ ...evidence, part_record_status }]),
        execute } as unknown as AsyncDatabaseClient;
      const result = await apply(client, input);
      const mutable = ["Draft", "NeedInfo"].includes(part_record_status);
      expect(execute).toHaveBeenCalledTimes(mutable ? 2 : 0);
      expect(result.status).toBe(mutable ? "promoted" : ["Released", "Active"].includes(part_record_status) ? "evidence_only" : "blocked_relation");
      if (mutable) expect(execute.mock.calls[0][0]).toContain("record_status IN ('Draft','NeedInfo')");
    }
  });
it.each(["Draft", "NeedInfo", "Released", "Active", "Obsolete", "Merged"])(
  "keeps both SQLite adapters within the %s content boundary", part_record_status => {
    for (const apply of [reconcileSldasmAssemblyEvidenceSync, reconcileSldasmAssemblyEvidenceForDrawingSync]) {
      const run = vi.fn();
      const database = { prepare: vi.fn(() => ({ all: () => [{ ...evidence, part_record_status }], run })) } as unknown as SqliteDatabase;
      const result = apply(database, input);
      const mutable = ["Draft", "NeedInfo"].includes(part_record_status);
      expect(run).toHaveBeenCalledTimes(mutable ? 2 : 0);
      expect(result.status).toBe(mutable ? "promoted" : ["Released", "Active"].includes(part_record_status) ? "evidence_only" : "blocked_relation");
    }
  });
