import assert from "node:assert/strict";
import { expect } from "playwright/test";

export async function verifyAssemblyReturn({page, origin, fixture}) {
  const verify = expect.configure({ timeout: 30_000 });
  const workspace = new URL("/numbering/drawings/" + encodeURIComponent(fixture.drawingId) + "/workspace", origin);
  workspace.searchParams.set("workId", fixture.workId);
  workspace.searchParams.set("returnTo", "/numbering/drawings");
  const drawingApi = "/api/pdm/drawing-revision-works/" + encodeURIComponent(fixture.workId);
  const leasePath = (kind, id) => "/api/pdm/edit-sessions/" + kind + "/" + encodeURIComponent(id);
  const mutations = [];
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === origin && (url.pathname.startsWith("/api/auth/") || response.status() >= 400)) {
      console.log("HTTP", response.status(), url.pathname);
    }
  });
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.origin === origin && url.pathname.startsWith("/api/pdm/") && !["GET", "HEAD"].includes(request.method())) {
      mutations.push({ method: request.method(), path: url.pathname });
    }
  });
  const read = async url => {
    const response = await page.request.get(url);
    assert.ok(response.ok(), "Readback failed: " + response.status());
    return (await response.json()).data;
  };
  await page.goto(origin + "/login?returnTo=" + encodeURIComponent(workspace.pathname + workspace.search));
  const login = page.locator('[aria-label="PDM 本機測試人員"]').getByRole("button", {name: fixture.actorLabel || "PDM 測試研發", exact: true});
  await verify(login).toBeVisible();
  const [signedIn, drawingRead] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === "/api/auth/local-host" && response.request().method() === "POST"),
    page.waitForResponse(response => new URL(response.url()).pathname === drawingApi, {timeout: 90_000}),
    login.click()
  ]);
  assert.ok(signedIn.ok(), "Native login returned " + signedIn.status());
  const drawingResult = await drawingRead.json();
  assert.ok(drawingRead.ok(), "Drawing read returned " + drawingRead.status() + " " + (drawingResult.error?.code ?? ""));
  const drawing = drawingResult.data;
  assert.equal(drawing.revisionId, fixture.revisionId);
  assert.equal(drawing.entityId, fixture.drawingId);
  assert.equal(drawing.workId, fixture.workId);
  await page.getByRole("button",{name:"編輯",exact:true}).first().click();
  const note = page.getByRole("textbox", {name: fixture.drawingField || "材質帶入值", exact: true});
  await verify(note).toBeEditable();
  const initialInput = await note.inputValue();
  const unsavedNote = initialInput + " C07";
  await note.fill(unsavedNote);
  const files = page.getByRole("tab", {name: "圖檔結構", exact: true});
  await files.click();
  const configuration = page.getByRole("combobox", {name: "目前編輯的 SOLIDWORKS 組態", exact: true});
  await verify(configuration).toBeVisible();
  const originalConfiguration = await configuration.inputValue();
  if (fixture.requireConfigurationSwitch) {
    assert.notEqual(originalConfiguration, fixture.configuration, "The multiconfiguration case must exercise a change");
  }
  if (originalConfiguration !== fixture.configuration) await configuration.selectOption(fixture.configuration);
  await verify(configuration).toHaveValue(fixture.configuration);
  const entryRead = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === "/api/pdm/boms/assembly-entry" && url.searchParams.get("configuration") === fixture.configuration && response.ok();
  });
  await page.getByRole("button", { name: /^開啟用料 BOM/ }).click();
  const entry = (await (await entryRead).json()).data;
  assert.equal(entry.drawingId, fixture.drawingId);
  const mother = entry.mothers.find(item => item.part.number === fixture.motherNumber);
  assert.ok(mother, "Expected the fixture mother in this drawing and configuration");
  const section = page.getByRole("region", {name: "組立來源的獨立 BOM"});
  const radio = section.getByRole("radio", {name: fixture.motherNumber + " " + mother.part.name, exact: true});
  await radio.check();
  const rows = mother.bom?.rows.filter(row => row.selector.kind === "work" && !row.readonly) ?? [];
  assert.ok(rows.length <= 1);
  let bomId, work;
  if (rows.length) {
    bomId = mother.bom.bomId;
    work = rows[0].selector.id;
    await radio.locator("../..").getByRole("button", {name: /^開啟 BOM 草稿/}).click();
  } else {
    const legacy = entry.legacySelection;
    const createPath = legacy ? "/api/pdm/boms/legacy-sources/" + encodeURIComponent(legacy.sourceId) + "/" + legacy.sourceVersion + "/adopt" : "/api/pdm/boms";
    const created = page.waitForResponse(response => new URL(response.url()).pathname === createPath && response.request().method() === "POST");
    await section.getByRole("button", {name: legacy ? "承接為獨立 BOM" : "建立用料 BOM", exact:true}).click();
    const response = await created;
    assert.ok(response.ok(), "Fixture draft creation failed: " + response.status());
    const result = (await response.json()).data;
    bomId = result.bomId;
    work = result.workId;
    assert.ok(bomId && work);
  }
  const bomApi = new URL("/api/pdm/boms/" + encodeURIComponent(bomId), origin);
  bomApi.search = new URLSearchParams({kind: "work", id: work}).toString();
  const before = await read(bomApi.href);
  assert.equal(before.selector.id, work);
  assert.equal(before.payload.mother.partId, mother.part.partId);
  const child = before.payload.lines.find(line => !line.parentId && line.included === true);
  assert.ok(child, "Expected an included direct child");
  const editStart = mutations.length;
  await page.getByTestId(child.id).locator(":scope > div").getByRole("button", {name: /^開啟明細 /}).click();
  const quantity = page.getByRole("complementary", {name:"BOM 用料明細"}).getByRole("textbox", {name:"用量", exact:true});
  await verify(quantity).toBeEditable();
  const changedQty = (await quantity.inputValue()) === "9" ? "8" : "9";
  await quantity.fill(changedQty);
  const dialog = page.getByRole("dialog", {name:"有尚未儲存的修改"});
  await page.getByRole("tab", {name:"2D 圖面", exact:true}).click();
  await dialog.getByRole("button", {name:"繼續編輯"}).click();
  await verify(quantity).toHaveValue(changedQty);
  const back = page.getByRole("button", {name:"返回圖號清單", exact:true});
  const discard = dialog.getByRole("button", {name:"放棄修改並返回"});
  const start = mutations.length;
  await back.click();
  await discard.click();
  await dialog.getByRole("button", {name:"繼續編輯"}).click();
  await verify(files).toHaveAttribute("aria-selected", "true");
  await verify(configuration).toHaveValue(fixture.configuration);
  await verify(note).toHaveValue(unsavedNote);
  assert.equal(new URL(page.url()).pathname, workspace.pathname);
  assert.equal(new URL(page.url()).searchParams.get("workId"), fixture.workId);
  assert.deepEqual(mutations.slice(start).filter(item => item.method === "DELETE"), [{method:"DELETE", path:leasePath("bom",work)}]);
  await back.click();
  await discard.click();
  await page.waitForURL(url => url.pathname === "/numbering/drawings");
  const afterDrawing = await read(origin + drawingApi);
  assert.equal(afterDrawing.revisionId, fixture.revisionId);
  assert.equal(afterDrawing.rowVersion, drawing.rowVersion);
  assert.deepEqual(afterDrawing.payload, drawing.payload);
  const afterBom = await read(bomApi.href);
  assert.equal(afterBom.rowVersion, before.rowVersion);
  assert.deepEqual(afterBom.payload, before.payload);
  for (const [kind, id] of [["bom", work], ["drawing", fixture.workId]]) {
    assert.equal((await read(origin + leasePath(kind,id))).editor, null);
  }
  await page.goto(workspace.href);
  await verify(note).toBeEditable();
  await verify(note).toHaveValue(initialInput);
  await back.click();
  await page.waitForURL(url => url.pathname === "/numbering/drawings");
  assert.ok(mutations.slice(editStart).every(item => item.path.startsWith("/api/pdm/edit-sessions/")), "Unexpected business mutation during discard");
  console.log(JSON.stringify({case: "C07", status: "PASS", origin, drawingId: fixture.drawingId, revisionId: fixture.revisionId,
    originalConfiguration, selectedConfiguration: fixture.configuration, configurationChanged: originalConfiguration !== fixture.configuration,
    verified: ["preserved pending drawing input", "isolated BOM release", "discard readback", "released drawing lock"]}));
}
