import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { getAsyncDatabaseClient, closeAsyncDatabaseClient } from "@/lib/db-async-provider";
import { createFileStorageService } from "@/lib/file-storage";
import {
  enqueuePreviewJobForSourceAsync,
  readClaimedPreviewSourceAsync,
  completePreviewJobAsync,
  heartbeatPreviewJobAsync,
} from "@/lib/preview-derivatives";
import { DrawingRecognitionAsyncRepository } from "@/lib/repositories/drawing-recognition-async-repository";
import {
  readClaimedDrawingRecognitionSource,
  completeDrawingRecognitionJob,
  heartbeatDrawingRecognitionJob,
} from "@/lib/drawing-recognition";
import { buildFilenameAdapterResult } from "@/lib/drawing-recognition-adapters";
import { POST as report } from "@/app/api/windows-service/report/route";
import { POST as preview } from "@/app/api/preview-jobs/claim/route";
import { POST as recognition } from "@/app/api/recognition-jobs/claim/route";
import { POST as assembly } from "@/app/api/assembly-analysis-jobs/claim/route";

import {
  hashJenfuPrincipalSessionId,
  JenfuPrincipalSessionRegistry,
} from "@/lib/jenfu-principal-session-registry";
export async function runJobs(claims) {
  const task = path.resolve(".tmp/dev121-shared-target");
  const owner = JSON.parse(fs.readFileSync(path.join(task, "owner.json")));
  assert.equal(owner.root, process.cwd());
  assert.equal(owner.pgdir, path.join(task, "cluster"));
  assert.match(owner.database, /^dev014_[a-f0-9]{20}$/u);
  assert.ok(Number.isInteger(owner.port));
  const admin = new pg.Client({ host: "127.0.0.1", port: owner.port, user: "postgres", database: owner.database });
  Object.assign(process.env, {
    PDM_STORAGE_PROVIDER: "local_repository",
    PDM_DB_PROVIDER: "postgres",
    DEV010_N2_DATABASE_BOUNDARY: "required",
    PDM_DATA_DIR: path.join(task, "jobs"),
    PDM_REPOSITORY_DIR: path.join(task, "jobs/repository"),
    PDM_POSTGRES_URL: "postgresql://dev122_runtime@127.0.0.1:" + owner.port + "/" + owner.database,
  });
  const runtime = getAsyncDatabaseClient();
  const out = path.resolve("output/health121", "worker-" + Date.now() + ".jsonl");
  const record = (event) => {
    fs.appendFileSync(out, JSON.stringify(event) + "\n");
    console.log(JSON.stringify(event));
  };
  const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const original = pg.Client.prototype.query;
  let sql = 0,
    upstream = 0;
  pg.Client.prototype.query = function (...args) {
    if (this.user === "dev122_runtime") {
      sql++;
      if (
        /orgmaster_contract|platform_contract|read_principal_session_authority|read_principal_login_state/u.test(
          args[0]?.text ?? args[0],
        )
      )
        upstream++;
    }
    return original.apply(this, args);
  };
  const handlers = { report, preview, recognition, assembly };
  const payloads = {
    report: { busy: false, supportsAssembly: true },
    preview: { leaseProtocolVersion: 2 },
    recognition: { allowNativeSources: true },
    assembly: { protocolVersion: 1, parserVersion: "solidworks-document-manager.assembly.v3" },
  };
  const companyId = "company-jenfu";
  async function request(device, kind) {
    const result = await handlers[kind](
      new Request(
        "http://127.0.0.1:" +
          owner.app +
          "/api/" +
          (kind === "report"
            ? "windows-service/report"
            : kind === "assembly"
              ? "assembly-analysis-jobs/claim"
              : kind + "-jobs/claim"),
        {
          method: "POST",
          headers: {
            authorization: "Bearer " + device.token,
            "x-pdm-worker-id": device.workerId,
            "content-type": "application/json",
          },
          body: JSON.stringify({ ...payloads[kind], workerId: device.workerId }),
        },
      ),
    );
    const data = result.status === 204 ? null : await result.json();
    if (!result.ok)
      throw Object.assign(new Error("route denied"), {
        code: data?.error?.code ?? data?.error,
        status: result.status,
      });
    if (kind === "report") return data?.kinds ?? [];
    return kind === "recognition" ? data : data?.job;
  }
  async function measure(stage, fn) {
    const t = performance.now(),
      before = sql;
    const value = await fn();
    return { value, ms: +(performance.now() - t).toFixed(3), sql: sql - before };
  }
  async function test(name, run) {
    try {
      await run();
    } catch (e) {
      process.exitCode = 1;
      record({
        name,
        failed: true,
        code: e.code ?? e.name,
        status: e.status,
        message: String(e.message).slice(0, 130),
        where: e.stack
          ?.split("\n")
          .filter((l) => l.includes("at "))
          .slice(0, 3),
      });
    }
  }
  try {
    await admin.connect();
    assert.equal(path.resolve((await admin.query("show data_directory")).rows[0].data_directory), owner.pgdir);
    await admin.query("SET search_path=ai_pdm_core,pg_catalog");
    const row = (
      await admin.query(
        "SELECT s.*,a.pdm_user_id,a.employee_id FROM principal_session_records s JOIN principal_accounts a USING(principal_id) WHERE s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND s.session_id_hash=$1",
        [hashJenfuPrincipalSessionId(claims.sessionId)],
      )
    ).rows[0];
    assert.ok(row?.permission_snapshot?.applicationAdministrator);
    const principal = row.principal_id,
      user = row.pdm_user_id;
    const initiator = {
      kind: "verified_principal",
      companyId,
      principalId: principal,
      pdmUserId: user,
      employeeId: row.employee_id,
      identityIssuer: row.identity_issuer,
      identitySubject: row.identity_subject,
      profileVersion: Number(row.profile_version),
      accountLifecycleVersion: Number(row.lifecycle_version),
      authEpoch: Number(row.principal_auth_epoch),
      authenticatedAt: row.authenticated_at.toISOString(),
      sessionIssuedAt: row.issued_at.toISOString(),
      sessionIdHash: row.session_id_hash,
    };
    const devices = [];
    for (const shared of [false, true]) {
      const id = randomUUID(),
        instance = randomUUID(),
        token = randomBytes(32).toString("base64url");
      await admin.query(
        "INSERT INTO windows_service_devices(id,company_id,name,credential_hash,status,instance_id,service_version,protocol_version,registered_by,owner_principal_id,is_company_parser) VALUES($1,$2,'health121',$3,'active',$4,'fixture',1,$5,$5,$6)",
        [id, companyId, hash(token), instance, principal, shared],
      );
      if (shared)
        await admin.query(
          "INSERT INTO windows_service_company_dispatch(company_id,device_id,enabled) VALUES($1,$2,true) ON CONFLICT(company_id) DO UPDATE SET device_id=excluded.device_id,enabled=true,generation=windows_service_company_dispatch.generation+1",
          [companyId, id],
        );
      const device = { id, token, workerId: id + ":" + instance, shared };
      devices.push(device);
      for (const kind of Object.keys(handlers))
        await test("empty-" + kind, async () => {
          const samples = [];
          for (let i = 0; i < (kind === "report" ? 20 : 2); i++) {
            const { value, ms, sql: queries } = await measure(kind, () => request(device, kind));
            assert.ok(kind === "report" ? value.length === 0 : !value);
            samples.push([ms, queries]);
          }
          record({ kind, shared, empty: true, samples, upstream });
        });
    }
    const device = devices[0];
    await admin.query(
      "UPDATE windows_service_company_dispatch SET enabled=false,generation=generation+1 WHERE device_id=$1",
      [devices[1].id],
    );
    const scope = { workerId: device.workerId, companyId, ownerPrincipalId: principal };
    const pending = [];
    for (const denied of [false, true])
      for (const kind of ["preview", "recognition"])
        await test(kind, async () => {
          const id = randomUUID(),
            asset = randomUUID(),
            rev = randomUUID(),
            bytes = randomBytes(8192);
          const file = "A0121-M01.slddrw";
          const stored = await createFileStorageService().putObject({
            key: "health121/" + id + "/" + file,
            bytes,
          });
          await admin.query(
            "INSERT INTO drawings(id,company_id,part_root_id,drawing_number) VALUES($1,$2,'dev121-sso-root',$3)",
            [id, companyId, "A" + id.slice(0, 5) + "-M01"],
          );
          await admin.query(
            "INSERT INTO drawing_revisions(id,company_id,drawing_id,revision) VALUES($1,$2,$3,'0.1')",
            [rev, companyId, id],
          );
          const source = (
            await admin.query(
              "INSERT INTO file_assets(id,storage_provider,storage_key,file_name,file_ext,file_size,content_hash,linked_entity_type,linked_entity_id,document_category,mime_type) VALUES($1,'local_repository',$2,$3,'slddrw',$4,$5,'drawing_revision',$6,'drawing_2d','application/octet-stream') RETURNING *",
              [asset, stored.key, file, bytes.length, hash(bytes), rev],
            )
          ).rows[0];
          await admin.query(
            "INSERT INTO drawing_revision_files(id,company_id,drawing_revision_id,source_file_asset_id,role,role_source) VALUES($1,$2,$3,$4,'drawing_2d','extension')",
            [randomUUID(), companyId, rev, asset],
          );
          const verifiedInitiator = { profile: { companyId, pdmUserId: user }, session: { ...initiator } };
          const enqueue = async () => {
            if (kind === "preview")
              return (
                await enqueuePreviewJobForSourceAsync(runtime, {
                  source: { ...source, company_id: companyId },
                  actorUserId: user,
                  principalInitiator: initiator,
                })
              ).jobId;
            const verified = {
              ...verifiedInitiator,
              session: { ...initiator, issuedAt: initiator.sessionIssuedAt, sessionId: claims.sessionId },
            };
            const created = await new DrawingRecognitionAsyncRepository(runtime).createSession({
              companyId,
              actorId: user,
              initiatorPrincipalId: principal,
              verifiedInitiator: verified,
              sourceContextType: "drawing_revision",
              sourceContextId: rev,
              drawingId: id,
              drawingRevisionId: rev,
            });

            return created.id;
          };
          const queued = await measure("enqueue", enqueue);
          if (denied) {
            pending.push({ kind, id: queued.value });
            return;
          }
          const start = performance.now();
          if (kind === "recognition") await new Promise((resolve) => setTimeout(resolve, 2050));
          const hint = await measure("report", () => request(device, "report"));
          assert.ok(hint.value.includes(kind));
          const claim = await measure("claim", () => request(device, kind));
          const picked = performance.now() - start,
            job = claim.value;
          assert.ok(job && (job.jobId ?? job.sessionId) === queued.value, "nonempty claim mismatch");
          const input = { ...scope, ...job, sourceId: job.sources?.[0]?.id };
          const heartbeat = await measure("heartbeat", () =>
            kind === "preview"
              ? heartbeatPreviewJobAsync(runtime, input)
              : heartbeatDrawingRecognitionJob({ ...input, client: runtime }),
          );
          const read = await measure("read", () =>
            kind === "preview"
              ? readClaimedPreviewSourceAsync(runtime, input)
              : readClaimedDrawingRecognitionSource({ ...input, client: runtime }),
          );
          assert.ok(read.value.bytes.equals(bytes));
          const complete = await measure("complete", () =>
            kind === "preview"
              ? completePreviewJobAsync(runtime, {
                  ...input,
                  status: "succeeded",
                  derivatives: [
                    {
                      kind: "thumbnail_png",
                      fileName: "fixture.png",
                      mimeType: "image/png",
                      contentBase64:
                        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
                    },
                  ],
                })
              : completeDrawingRecognitionJob({
                  ...input,
                  client: runtime,
                  results: job.sources.map(buildFilenameAdapterResult),
                }),
          );
          assert.ok(kind === "preview" ? complete.value.accepted : complete.value.status === "review_ready");
          record({
            kind,
            id: id.slice(0, 8),
            picked,
            completed: performance.now() - start,
            upstream,
            stages: [queued, hint, claim, heartbeat, read, complete].map((v) => [v.ms, v.sql]),
          });
        });
    await new JenfuPrincipalSessionRegistry(runtime).revoke(claims, "logout");
    await new Promise((resolve) => setTimeout(resolve, 2050));
    for (const { kind, id } of pending)
      await test("revoked-" + kind, async () => {
        const result = await measure(kind, () => request(device, kind));
        assert.ok(!result.value);
        const table = kind === "preview" ? "preview_jobs" : "drawing_recognition_sessions";
        const { status, error_code } = (
          await admin.query("SELECT status,error_code FROM " + table + " WHERE id=$1", [id])
        ).rows[0];
        assert.equal(status, kind === "preview" ? "failed" : "extraction_failed");
        assert.ok(error_code);
        assert.ok(!(await request(device, "report")).includes(kind));
        record({ kind, revoked: true, ms: result.ms, sql: result.sql, status, error_code });
      });
    for (const d of devices) {
      await admin.query(
        "UPDATE windows_service_devices SET status='revoked',instance_id=NULL,revoked_at=clock_timestamp(),revoked_by=registered_by WHERE id=$1",
        [d.id],
      );
      await assert.rejects(request(d, "report"), { status: 403 });
    }
    assert.equal(upstream, 0);
  } finally {
    pg.Client.prototype.query = original;
    await closeAsyncDatabaseClient();
    await admin.end();
  }
}
