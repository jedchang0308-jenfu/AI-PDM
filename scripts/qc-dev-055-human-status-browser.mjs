#!/usr/bin/env node

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import Database from "better-sqlite3";

const root = process.cwd();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-pdm-dev055-browser-"));
const distDirRelative = `.tmp/next-qc-dev055-${crypto.randomUUID()}`;
const runId = crypto.randomUUID();
const outputDir = path.join(root, "output", "playwright", "dev-055-human-status", runId);
const nextCli = path.join(root, "node_modules", "next", "dist", "bin", "next");
const port = await getFreePort();
const baseUrl = `http://127.0.0.1:${port}`;
let child;
let browser;

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

async function waitForServer() {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/login`);
      if (response.status < 500) return;
    } catch {}
    await delay(400);
  }
  throw new Error("DEV-055 browser server did not start");
}

function startServer() {
  const sourceDb = path.join(root, "data", "ai-pdm.sqlite");
  const targetDb = path.join(tempDir, "ai-pdm.sqlite");
  if (fs.existsSync(sourceDb)) {
    fs.copyFileSync(sourceDb, targetDb);
    const fixtureDb = new Database(targetDb);
    fixtureDb.prepare("UPDATE users SET password_hash = NULL, account_status = 'active', system_role_enabled = 1 WHERE email = 'admin@example.com'").run();
    fixtureDb.prepare("UPDATE auth_identities SET status = 'active' WHERE login_identifier = 'admin@example.com'").run();
    fixtureDb.transaction(() => {
      const now = "2026-08-17T00:00:00.000Z";
      fixtureDb.prepare(`INSERT INTO numbering_draft_workspaces (
        id, company_id, draft_mode, lifecycle_status, owner_id, created_by, row_version, created_at, updated_at
      ) VALUES ('dev055-browser-workspace', 'company-jenfu', 'new_bundle', 'active', 'user-engineer-demo', 'user-engineer-demo', 1, ?, ?)` ).run(now, now);
      fixtureDb.prepare(`INSERT INTO numbering_draft_roots (
        id, company_id, workspace_id, core_name, item_kind, rule_version_id, created_at, updated_at
      ) VALUES ('dev055-browser-root', 'company-jenfu', 'dev055-browser-workspace', '狀態驗證總成', 'manufactured', 'numbering-rule-v3-alpha-root', ?, ?)` ).run(now, now);
      fixtureDb.prepare(`INSERT INTO numbering_draft_parts (
        id, company_id, workspace_id, root_draft_id, part_name, item_kind, is_universal, created_at, updated_at
      ) VALUES ('dev055-browser-part', 'company-jenfu', 'dev055-browser-workspace', 'dev055-browser-root', '狀態驗證總成', 'manufactured', 0, ?, ?)` ).run(now, now);
      fixtureDb.prepare(`INSERT INTO numbering_draft_drawings (
        id, company_id, workspace_id, root_draft_id, purpose_code, purpose_description,
        is_primary_manufacturing, created_at, updated_at
      ) VALUES ('dev055-browser-drawing', 'company-jenfu', 'dev055-browser-workspace', 'dev055-browser-root', 'M', '製造圖', 1, ?, ?)` ).run(now, now);
      fixtureDb.prepare(`INSERT INTO numbering_draft_relations (
        id, company_id, workspace_id, drawing_draft_id, part_draft_id, link_type, is_primary, created_at, updated_at
      ) VALUES ('dev055-browser-relation', 'company-jenfu', 'dev055-browser-workspace', 'dev055-browser-drawing', 'dev055-browser-part', 'primary_manufacturing', 1, ?, ?)` ).run(now, now);
      for (const [id, itemType, itemId, candidateCode, sequenceNo] of [
        ["dev055-browser-root-reservation", "root", "dev055-browser-root", "QX055", 55],
        ["dev055-browser-part-reservation", "part", "dev055-browser-part", "QX055-P01", 1],
        ["dev055-browser-drawing-reservation", "drawing", "dev055-browser-drawing", "QX055-M01", 1]
      ]) {
        fixtureDb.prepare(`INSERT INTO number_candidate_reservations (
          id, company_id, workspace_id, draft_item_type, draft_item_id, candidate_code, sequence_scope_key,
          sequence_no, reservation_state, row_version, created_by, created_at, updated_at
        ) VALUES (?, 'company-jenfu', 'dev055-browser-workspace', ?, ?, ?, ?, ?, 'active', 1, 'user-engineer-demo', ?, ?)` )
          .run(id, itemType, itemId, candidateCode, `dev055-browser:${itemType}`, sequenceNo, now, now);
        const table = itemType === "root" ? "numbering_draft_roots" : itemType === "part" ? "numbering_draft_parts" : "numbering_draft_drawings";
        fixtureDb.prepare(`UPDATE ${table} SET candidate_reservation_id = ? WHERE id = ?`).run(id, itemId);
      }
      fixtureDb.prepare(`INSERT INTO drawings (
        id, company_id, drawing_number, lifecycle_state, workspace_id, drawing_draft_id,
        candidate_reservation_id, purpose_code, purpose_description, sequence_no,
        is_primary_manufacturing, owner_id, row_version, created_by, created_at, updated_at
      ) VALUES ('drawing-dev055-browser-drawing', 'company-jenfu', 'QX055-M01', 'building',
        'dev055-browser-workspace', 'dev055-browser-drawing', 'dev055-browser-drawing-reservation',
        'M', '製造圖', 1, 1, 'user-engineer-demo', 1, 'user-engineer-demo', ?, ?)` ).run(now, now);
      fixtureDb.prepare(`INSERT INTO part_roots (
        id, company_id, root_code, core_name, item_kind, record_status, rule_version_id, created_by, created_at, updated_at
      ) VALUES ('dev055-browser-formal-root', 'company-jenfu', 'Z055', '正式狀態驗證總成', 'manufactured', 'Active',
        'numbering-rule-v3-alpha-root', 'user-engineer-demo', ?, ?)` ).run(now, now);
      fixtureDb.prepare(`INSERT INTO part_numbers (
        id, company_id, part_root_id, part_number, sequence_no, sequence_code, part_name, item_kind,
        record_status, rule_version_id, created_by, created_at, updated_at
      ) VALUES ('dev055-browser-formal-part', 'company-jenfu', 'dev055-browser-formal-root', 'Z055-P01', 1, '01',
        '正式狀態驗證總成', 'manufactured', 'Active', 'numbering-rule-v3-alpha-root', 'user-engineer-demo', ?, ?)` ).run(now, now);
      fixtureDb.prepare(`INSERT INTO drawing_numbers (
        id, company_id, part_root_id, drawing_number, purpose_code, purpose_description, sequence_no,
        is_primary_manufacturing, record_status, rule_version_id, created_by, created_at, updated_at
      ) VALUES ('dev055-browser-formal-drawing', 'company-jenfu', 'dev055-browser-formal-root', 'Z055-M01', 'M', '製造圖', 1,
        1, 'Active', 'numbering-rule-v3-alpha-root', 'user-engineer-demo', ?, ?)` ).run(now, now);
      fixtureDb.prepare(`INSERT INTO drawing_part_links (
        id, drawing_number_id, part_number_id, link_type, created_by, created_at
      ) VALUES ('dev055-browser-formal-relation', 'dev055-browser-formal-drawing', 'dev055-browser-formal-part',
        'primary_manufacturing', 'user-engineer-demo', ?)` ).run(now);
      fixtureDb.prepare(`INSERT INTO drawings (
        id, company_id, drawing_number, lifecycle_state, formal_drawing_number_id, part_root_id,
        purpose_code, purpose_description, sequence_no, is_primary_manufacturing, rule_version_id,
        row_version, created_by, created_at, updated_at
      ) VALUES ('drawing-formal-dev055-browser-formal-drawing', 'company-jenfu', 'Z055-M01', 'rd_controlled',
        'dev055-browser-formal-drawing', 'dev055-browser-formal-root', 'M', '製造圖', 1, 1,
        'numbering-rule-v3-alpha-root', 1, 'user-engineer-demo', ?, ?)` ).run(now, now);
    })();
    fixtureDb.close();
  }
  child = spawn(process.execPath, [nextCli, "dev", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: root,
    env: {
      ...process.env,
      PDM_AUTH_MODE: "demo",
      PDM_DB_PROVIDER: "sqlite",
      PDM_DATA_DIR: tempDir,
      PDM_REPOSITORY_DIR: path.join(tempDir, "repository"),
      PDM_RELEASE_MODE: "local_stub",
      PDM_NUMBER_STATE_FLOW_V1: "true",
      PDM_NUMBER_LIFECYCLE_V2: "true",
      PDM_UNIFIED_DRAWING_WORKBENCH_V1: "true",
      PDM_UNIFIED_PART_RELATION_WORKBENCH_V1: "true",
      PDM_PUBLIC_BASE_URL: baseUrl,
      PDM_NEXT_DIST_DIR: distDirRelative
    },
    stdio: "ignore"
  });
}

async function stopServer() {
  if (!child || child.exitCode !== null) return;
  child.kill("SIGINT");
  await Promise.race([
    new Promise((resolve) => child.once("exit", resolve)),
    delay(4000).then(() => child.kill("SIGTERM"))
  ]);
}

async function removeTempDir() {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 2, retryDelay: 200 });
      return;
    } catch {
      await delay(300);
    }
  }
}

try {
  startServer();
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
  const appBaseUrl = new URL(page.url()).origin;
  const loginResult = await page.evaluate(async (target) => {
    const response = await fetch(`${target}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "admin@example.com", password: "pdm-demo" })
    });
    return { status: response.status, body: await response.json().catch(() => ({})) };
  }, appBaseUrl);
  assert.equal(loginResult.status, 200, `demo password login failed: ${JSON.stringify(loginResult.body)}`);

  const apiChecks = [
    ["parts", "/api/parts?limit=5"],
    ["relations", "/api/numbering/relations?limit=5"],
    ["drawings", "/api/numbering/drawings/workbench?view=all&limit=5"]
  ];
  const apiBodies = {};
  for (const [name, route] of apiChecks) {
    const result = await page.evaluate(async (target) => {
      const response = await fetch(target, { cache: "no-store" });
      return { status: response.status, cacheControl: response.headers.get("cache-control"), body: await response.json().catch(() => ({})) };
    }, `${appBaseUrl}${route}`);
    if (result.status !== 200) throw new Error(`${name} API must return 200: ${result.status} ${JSON.stringify(result.body)}`);
    assert.match(result.cacheControl ?? "", /private.*no-store/u, `${name} viewer-specific API must not use shared caching`);
    apiBodies[name] = result.body;
  }
  assert.ok((apiBodies.parts.parts ?? []).every((part) => part.humanStatus?.label), "part API rows need humanStatus");
  assert.ok((apiBodies.parts.parts ?? []).every((part) => part.viewerStatus?.label), "part API rows need viewerStatus");
  assert.ok((apiBodies.parts.parts ?? []).every((part) => part.availabilityScope?.scope), "part API rows need availabilityScope");
  assert.ok((apiBodies.relations.roots ?? []).every((root) => root.humanStatus?.label), "relation API roots need humanStatus");
  assert.ok((apiBodies.relations.roots ?? []).every((root) => root.viewerStatus?.label), "relation API roots need viewerStatus");
  assert.ok((apiBodies.relations.roots ?? []).every((root) => root.availabilityScope?.scope), "relation API roots need availabilityScope");
  assert.ok((apiBodies.relations.roots ?? []).flatMap((root) => [...(root.drawings ?? []), ...(root.parts ?? [])]).every((entity) => entity.availabilityScope?.scope), "relation child rows need availabilityScope");
  assert.ok((apiBodies.drawings.rows ?? []).every((row) => row.humanStatus?.label), "drawing API rows need humanStatus");
  assert.ok((apiBodies.drawings.rows ?? []).every((row) => row.viewerStatus?.label), "drawing API rows need viewerStatus");
  assert.ok((apiBodies.drawings.rows ?? []).every((row) => row.availabilityScope?.scope), "drawing API rows need availabilityScope");
  const allowedViewerLabels = new Set(["待你處理", "等他人處理", "系統處理中", "可使用", "已結束", "負責人待確認", "研發可用", "生產可用", "可用範圍待確認"]);
  for (const rows of [apiBodies.parts.parts ?? [], apiBodies.relations.roots ?? [], apiBodies.drawings.rows ?? []]) {
    assert.ok(rows.every((row) => allowedViewerLabels.has(row.viewerStatus?.label)), "first-level status must use the compact viewer vocabulary");
  }

  const routes = ["/parts", "/numbering/search", "/numbering/drawings"];
  for (const route of routes) {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      await page.goto(`${appBaseUrl}${route}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(5000);
      const body = await page.locator("body").innerText();
      assert.equal(body.includes("草稿確認"), false, `${route} must not show ambiguous 草稿確認`);
      const statusFilterOptions = await page.locator("select option").evaluateAll((options) => options.map((option) => option.textContent?.trim()).filter(Boolean));
      assert.ok(statusFilterOptions.includes("編輯中"), `${route} must expose canonical work-status filter; body=${body.slice(-500)}`);
      assert.equal(statusFilterOptions.some((option) => option.includes("待負責人處理")), false, `${route} must hide legacy responsibility filter vocabulary`);
      if (route === "/numbering/drawings") {
        const headers = await page.locator(".drawing-workbench-table thead th").allTextContents();
        assert.deepEqual(headers.map((value) => value.trim()).filter(Boolean), ["圖號", "品名", "料號", "工作狀態"], "drawing list must expose part number after name as a separate scan column");
        assert.equal(await page.locator('.drawing-workbench-table td[data-label="下一步"]').count(), 0, "drawing list must not repeat next-step actions");
      }
      fs.mkdirSync(outputDir, { recursive: true });
      const routeSlug = route.replace(/^\//u, "").replaceAll("/", "-");
      await page.screenshot({ path: path.join(outputDir, `${routeSlug}-${viewport.width}x${viewport.height}.png`), fullPage: true });
    }
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${appBaseUrl}/parts`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(5000);
  const partRows = page.locator("[data-part-workbench-row='true']");
  if (await partRows.count()) {
    await partRows.first().click();
    try {
      await page.locator(".pdm-detail-drawer").waitFor({ state: "visible", timeout: 10000 });
    } catch {
      throw new Error(`part drawer did not open; body=${(await page.locator("body").innerText()).slice(-1000)}`);
    }
    assert.equal(await page.locator(".pdm-detail-drawer-floating-actions").count(), 0, "part drawer must not have floating navigation controls");
    assert.ok(await page.locator(".pdm-detail-drawer button[aria-label*='關閉']").count(), "part drawer must have one inline close button");
    const statusBadge = page.locator(".human-status-badge").last();
    await statusBadge.waitFor({ state: "visible", timeout: 10000 });
    const statusAnchor = page.locator(".human-status-badge-anchor:visible").last();
    await statusAnchor.focus();
    const statusPopover = page.locator(".human-status-detail-popover:visible").last();
    await statusPopover.waitFor({ state: "visible", timeout: 5000 });
    const statusPopoverText = await statusPopover.innerText();
    assert.match(statusPopoverText, /目前|需要|等待|可用範圍|完成後會自動更新/u, "status detail must use human language");
    assert.equal(await statusAnchor.getAttribute("aria-expanded"), "true", "status detail must open on focus");
    await page.keyboard.press("Escape");
    assert.equal(await statusAnchor.getAttribute("aria-expanded"), "false", "status detail must close on Escape");
  }

  await page.goto(`${appBaseUrl}/numbering/drawings`, { waitUntil: "domcontentloaded" });
  const drawingStatusFilter = page.locator(".pdm-workbench-toolbar label").filter({ hasText: "工作狀態" }).locator("select");
  await drawingStatusFilter.waitFor({ state: "visible", timeout: 10_000 });
  assert.equal(await drawingStatusFilter.count(), 1, "drawing workbench must expose one work-status filter");
  assert.deepEqual(
    (await drawingStatusFilter.locator("option").allTextContents()).map((value) => value.trim()),
    ["全部", "編輯中", "審核中", "待確認", "研發版可使用", "量產版可使用"],
    "drawing work-status filter must use the canonical six-value vocabulary"
  );
  await drawingStatusFilter.selectOption("editing");
  await page.waitForURL(/humanStatus=editing/u, { timeout: 10_000 });
  assert.match(page.url(), /humanStatus=editing/u, "drawing work-status filter must update the URL state");
  const ownerStatusCategories = await page.locator(".drawing-workbench-table .human-status-badge").evaluateAll((badges) => badges.map((badge) => badge.getAttribute("data-responsibility-status-category")));
  assert.ok(ownerStatusCategories.every((category) => category === "owner"), "owner status filter must use stable responsibility category");

  await page.goto(`${appBaseUrl}/numbering/search`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(5000);
  const relationRows = page.locator("[data-relation-workbench-row='true']");
  if (await relationRows.count()) {
    assert.ok(await page.locator(".human-status-badge").count(), "relation list must show primary human status");
    await relationRows.first().locator("button.pdm-identity-code").first().click();
    await page.locator(".pdm-detail-drawer").waitFor({ state: "visible" });
    assert.ok(await page.locator(".pdm-detail-drawer button[aria-label*='關閉']").count(), "relation drawer must have inline close button");
  }

  await page.goto(`${appBaseUrl}/numbering/drawings`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(5000);
  const drawingRows = page.locator("[data-drawing-workbench-row='true']");
  if (await drawingRows.count()) {
    await drawingRows.first().locator("button.link-button").first().click();
    await page.locator(".pdm-detail-drawer").waitFor({ state: "visible" });
    assert.ok(await page.locator(".human-status-badge:visible").count() >= 1, "drawing drawer must show one primary human status");
    assert.ok(await page.locator(".pdm-detail-drawer button[aria-label*='關閉']").count(), "drawing drawer must have inline close button");
  }

  console.log(JSON.stringify({ suite: "DEV-055 human status browser", passed: true, port, dataCounts: {
    parts: apiBodies.parts.parts?.length ?? 0,
    relations: apiBodies.relations.roots?.length ?? 0,
    drawings: apiBodies.drawings.rows?.length ?? 0
  } }, null, 2));
} finally {
  await browser?.close();
  await stopServer();
  await removeTempDir();
}
