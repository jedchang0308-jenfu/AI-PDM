import { stabilizeNextDevelopmentUpdates } from "./dev134-next-browser-stability.mjs";
import assert from "node:assert/strict";
import { expect } from "playwright/test";

export async function verifyMixedAssembly({ browser, page, origin, fixture, bomId, workId }) {
  const check = expect.configure({ timeout: 45_000 });
  const root = "/api/pdm/boms/" + bomId;
  const view = new URLSearchParams({ kind: "work", id: workId });
  const standalone = origin + "/numbering/assembly-boms/workspace?bomId=" + bomId + "&" + view;
  const assembly = origin + "/numbering/drawings/" + fixture.drawingId + "/workspace?" +
    new URLSearchParams({ workId: fixture.workId, view: "assembly", returnTo: "/numbering/drawings" });
  async function read() {
    const result = await page.request.get(origin + root + "?" + view);
    assert.ok(result.ok());
    return (await result.json()).data;
  }
  const before = await read();
  const parent = before.payload.lines.find(line => line.included === true && line.partId);
  const excluded = before.payload.lines.find(line => line.included === false);
  const pending = before.payload.lines.find(line => line.included === null);
  assert.ok(parent && excluded && pending);
  await page.goto(standalone);
  const detail = page.getByRole("complementary", { name: "BOM 用料明細" });
  await check(page.getByTestId(excluded.id)).toHaveCount(0);
  await check(page.getByTestId(pending.id)).toBeVisible();
  await page.getByRole("checkbox", { name: "顯示未納入項目" }).check();
  const muted = page.getByTestId(excluded.id).locator('[data-excluded="true"]').first();
  await check(muted).toBeVisible();
  await check(muted).toHaveCSS("background-color", "rgb(238, 240, 243)");
  await page.getByTestId(parent.id).getByRole("button", { name: /^開啟明細 / }).first().click();
  await detail.getByRole("button", { name: "加入用料", exact: true }).click();
  await check(detail.getByLabel("加入至")).toHaveValue(parent.id);
  const input = name => detail.getByRole("textbox", { name, exact: true });
  await input("用料名稱").fill("驗收用潤滑脂");
  await input("用量").fill("2.5");
  await input("單位").fill("g");
  await check(page.getByRole("button",{name:"儲存",exact:true})).toBeEnabled();
  const peerContext = await browser.newContext();
  await stabilizeNextDevelopmentUpdates(peerContext);
  try {
    const peer = await peerContext.newPage();
    await peer.goto(origin + "/login?returnTo=" + encodeURIComponent(assembly.substring(origin.length)));
    await peer.getByRole("button", { name: "PDM 本機系統管理員", exact: true }).click();
    await peer.waitForURL(url => url.pathname.endsWith("/workspace"));
    await peer.getByRole("tab", { name: "圖檔結構", exact: true }).click();
    const fileNodes = peer.getByRole("button", { name: /^開啟明細 / });
    await check(fileNodes.first()).toBeVisible();
    const names = await fileNodes.evaluateAll(nodes => nodes.map(node => node.getAttribute("aria-label")));
    await peer.getByRole("button", { name: /^開啟用料 BOM/ }).click();
    const entry = peer.getByRole("region", { name: "組立來源的獨立 BOM" });
    const draft = entry.getByRole("button", { name: /^開啟 BOM 草稿/ });
    await check(draft).toHaveCount(1);
    await draft.click();
    await check(peer.getByText(/正在編輯，目前為唯讀/)).toBeVisible();
    const embedded = peer.locator("[data-pdm-edit-page].is-embedded");
    await check(embedded.getByRole("button", { name: "儲存", exact: true })).toHaveCount(0);
    await peer.getByRole("button", { name: "返回組立圖", exact: true }).click();
    await check(peer.getByRole("tab", { name: "圖檔結構", exact: true })).toHaveAttribute("aria-selected", "true");

    const sendDrawing = peer.getByRole("button", { name: "送審", exact: true });
    const sent = peer.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/pdm/drawing-revision-works/" + fixture.workId + "/submit");
    await sendDrawing.click();
    assert.ok((await sent).ok(), "Drawing submission should allow a pending, independently locked BOM");
    const saveButton=page.getByRole("button", { name: "儲存", exact: true });
    await check(saveButton).toBeEnabled();
    const [saveResponse]=await Promise.all([page.waitForResponse(r => r.request().method() === "PATCH" && new URL(r.url()).pathname === root + "/works/" + workId),saveButton.click()]);
    assert.ok(saveResponse.ok(), "The BOM owner can save while the drawing awaits review");
    const result = await read();
    const manual = result.payload.lines.find(line => line.name === "驗收用潤滑脂");
    assert.ok(manual);
    assert.deepEqual([manual.parentId, manual.partId, manual.origin, manual.quantity, manual.unit], [parent.id, null, "manual", "2.5", "g"]);
    assert.equal(result.status, "editing");
    assert.equal(result.payload.lines.length, before.payload.lines.length + 1);
    await peer.goto(assembly);
    await peer.getByRole("tab", { name: "圖檔結構", exact: true }).click();
    await check(fileNodes.first()).toBeVisible();
    assert.deepEqual(await fileNodes.evaluateAll(nodes => nodes.map(node => node.getAttribute("aria-label"))), names);
    console.log("PASS: locked assembly shortcut is read-only, mixed BOM visibility, nested manual line saves during drawing review, CAD tree unchanged");
  } finally { await peerContext.close(); }
}
