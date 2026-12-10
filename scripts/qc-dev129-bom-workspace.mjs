import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const origin = 'http://localhost:1021';
const output = path.resolve('output/qa/dev129-bom-workspace');
const browser = await chromium.launch({
  headless: true,
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
});
try {
  await fs.mkdir(output, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1242, height: 678 } });
  const login = await context.request.post(origin + '/api/auth/local-host', {
    headers: { origin }, data: { id: 'administrator' },
  });
  assert.equal(login.status(), 200, 'local isolated actor login');
  const listing = await context.request.get(origin + '/api/pdm/assembly-boms?query=A0054', { timeout: 120000 });
  assert.equal(listing.status(), 200, 'protected BOM listing');
  const list = await listing.json();
  const item = list.data.find(value => value.configuration === '預設');
  assert.ok(item, 'A0054 default configuration exists');
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + '/numbering/assembly-boms', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.getByRole('link', { name: 'A0054-M01', exact: true }).first().waitFor({ timeout: 120000 });
  await page.getByRole('link', { name: 'A0054-M01', exact: true }).first().click();
  await page.getByRole('button', { name: '待處理 1', exact: true }).waitFor({ timeout: 120000 });
  const nodes = page.locator('[data-bom-key]');
  assert.equal(await nodes.count(), 3);
  for (const node of await nodes.all()) {
    const box = await node.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= 1242 && box.y >= 0 && box.y + box.height < 678,
      'A0054 components remain in the initial viewport');
  }
  await page.screenshot({ path: path.join(output, 'a0054-compact.png') });
  await page.getByRole('button', { name: '待處理 1', exact: true }).click();
  await page.getByRole('complementary', { name: 'BOM 組件明細' }).waitFor();
  await page.getByRole('button', { name: '階層表', exact: true }).click();
  assert.equal(await page.locator('[data-select][aria-pressed="true"]').count(), 1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(output, 'a0054-mobile.png') });
  // A separate browser-only response fixture exercises deep UI behavior.
  // The real A0054 endpoint and stored source remain untouched.
  const bomUrl = origin + '/api/pdm/drawing-revision-works/' + item.workId + '/assembly-packages/' + item.packageId + '/bom';
  const bomResponse = await context.request.get(bomUrl + '?configuration=' + encodeURIComponent(item.configuration));
  assert.equal(bomResponse.status(), 200);
  const bom = await bomResponse.json();
  const summaryResponse = await context.request.get(bomUrl.replace(/\/bom$/u, ''));
  const summary = await summaryResponse.json();
  const main = summary.data.mainEntryKey;
  const component = (key, parent, label) => ({
    rowKey: key, parentKey: parent, partNumber: label, configuration: item.configuration,
    quantity: '1', unit: 'EA', disposition: 'matched',
  });
  const fixtureRows = [
    component('left', main, 'LEFT-ASSEMBLY'),
    component('right', main, 'RIGHT-ASSEMBLY'),
    component('left-sub', 'left', 'LEFT-SUBASSEMBLY'),
    component('left-leaf-1', 'left-sub', 'TARGET-BOLT'),
    component('left-leaf-2', 'left-sub', 'OTHER-BOLT'),
    component('right-leaf', 'right', 'RIGHT-BOLT'),
  ];
  await page.route('**/assembly-packages/*/bom?*', route => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ data: { ...bom.data, rows: fixtureRows } }),
  }));
  await page.setViewportSize({ width: 1242, height: 678 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTitle('LEFT-SUBASSEMBLY', { exact: true }).waitFor();
  assert.equal(await page.getByTitle('TARGET-BOLT', { exact: true }).count(), 0);
  await page.getByRole('textbox', { name: '搜尋 BOM 組件' }).fill('TARGET-BOLT');
  await page.getByRole('button', { name: '定位', exact: true }).click();
  await page.getByTitle('TARGET-BOLT', { exact: true }).waitFor();
  assert.equal(await page.getByTitle('TARGET-BOLT', { exact: true }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: '關閉明細', exact: true }).click();
  const before = await page.locator('[data-bom-key="right"]').boundingBox();
  await page.getByRole('button', { name: '收合 LEFT-ASSEMBLY', exact: true }).click();
  assert.equal(await page.getByTitle('TARGET-BOLT', { exact: true }).count(), 0);
  const after = await page.locator('[data-bom-key="right"]').boundingBox();
  assert.ok(before && after && after.x < before.x, 'collapsing a branch packs siblings closer');
  await page.screenshot({ path: path.join(output, 'nested-ui-fixture.png') });
  assert.deepEqual(errors, []);
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify({
    status: 'PASS', origin, environment: 'local standalone isolated database',
    checkedAt: new Date().toISOString(), item, nodeCount: 3,
    checks: ['normal listing to workspace navigation', 'compact initial viewport', 'attention selection', 'shared selection on table switch', 'mobile details'],
    syntheticUiChecks: ['deep search expands ancestor path', 'deep search selects target', 'collapse removes hidden descendants', 'collapse packs adjacent branch'],
    businessWrites: false,
  }, null, 2));
  console.log(JSON.stringify({ status: 'PASS', output, checks: 5, syntheticUiChecks: 4, businessWrites: false }));
} finally {
  await browser.close();
}
