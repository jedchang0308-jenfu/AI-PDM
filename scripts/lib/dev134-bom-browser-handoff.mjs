import assert from "node:assert/strict";
import { expect } from "playwright/test";

export async function verifyBomHandoff({browser, page, origin, bomId, workId, childId, motherNumber}) {
  const verify = expect.configure({timeout: 30_000});
  const listPath = "/numbering/assembly-boms";
  const api = origin + "/api/pdm/boms/" + encodeURIComponent(bomId) + "?" + new URLSearchParams({kind: "work", id: workId});
  const lock = origin + "/api/pdm/edit-sessions/bom/" + encodeURIComponent(workId);
  const saved = async (target, url) => {
    const response = await target.request.get(url);
    assert.equal(response.status(), 200);
    return (await response.json()).data;
  };
  const openChild = async target => {
    await target.getByTestId(childId).locator(":scope > div").getByRole("button", {name: /^開啟明細 /}).click();
    return target.getByRole("complementary", {name: "BOM 用料明細"}).getByRole("textbox", {name: "用量", exact: true});
  };
  const other = await browser.newContext();
  try {
    const peer = await other.newPage();
    await peer.goto(origin + "/login?returnTo=" + encodeURIComponent(listPath));
    await peer.getByRole("button", {name: "PDM 本機系統管理員", exact: true}).click();
    await peer.waitForURL(url => url.pathname === listPath);
    if (new URL(page.url()).pathname !== listPath) await page.goto(origin + listPath);
    const search = page.getByRole("textbox", {name: "搜尋母件料號或品名"});
    await search.fill(motherNumber);
    await page.getByRole("row").filter({hasText: motherNumber}).first().click();
    await page.waitForURL(url => url.searchParams.get("id") === workId);
    const quantity = await openChild(page);
    await verify(quantity).toBeEditable();
    const original = await quantity.inputValue();
    const next = original === "7" ? "8" : "7";
    await quantity.fill(next);
    const peerSearch = peer.getByRole("textbox", {name:"搜尋母件料號或品名"});
    await peerSearch.fill(motherNumber);
    await peer.getByRole("row").filter({hasText:motherNumber}).first().click();
    await peer.waitForURL(url => url.searchParams.get("id") === workId);
    await verify(peer.getByText(/正在編輯，目前為唯讀/)).toBeVisible();
    const before = await saved(page, api), owner = await saved(page, lock);
    assert.ok(owner.editor?.id);
    await verify(quantity).toHaveValue(next);
    const [write] = await Promise.all([
      page.waitForResponse(response => response.request().method() === "PATCH" &&
        new URL(response.url()).pathname === "/api/pdm/boms/" + bomId + "/works/" + workId),
      page.getByRole("button", {name: "儲存", exact: true}).click()
    ]);
    assert.equal(write.status(), 200, "BOM save must commit before reading from the second session");
    await verify(page.getByRole("button", {name: "儲存", exact: true})).toBeDisabled();
    const updated = await saved(peer, api);
    assert.equal(updated.payload.lines.find(line => line.id === childId)?.quantity, next);
    assert.equal(updated.label, before.label);
    assert.ok(updated.rowVersion > before.rowVersion);
    assert.equal((await saved(peer, lock)).editor.id, owner.editor.id);
    const back = target => target.getByRole("button", {name: "返回上一個工作清單", exact: true});
    await back(page).click();
    await page.waitForURL(url => url.pathname === listPath);
    await verify(peer.getByRole("button", {name: "編輯草稿", exact: true})).toBeVisible({timeout: 45_000});
    await peer.getByRole("button", {name: "編輯草稿", exact: true}).click();
    const peerQuantity = await openChild(peer);
    await verify(peerQuantity).toBeEditable();
    await verify(peerQuantity).toHaveValue(next);
    assert.notEqual((await saved(peer, lock)).editor.id, owner.editor.id);
    await peerQuantity.fill(original);
    await back(peer).click();
    await peer.getByRole("dialog", {name: "有尚未儲存的修改"}).getByRole("button", {name: "儲存並返回"}).click();
    await peer.waitForURL(url => url.pathname === listPath);
    const restored = await saved(peer, api);
    assert.equal(restored.payload.lines.find(line => line.id === childId)?.quantity, original);
    assert.equal((await saved(peer, lock)).editor, null);
    console.log(JSON.stringify({case: "BOM two-editor handoff", status: "PASS", verified: ["workbench entry", "peer initially read-only", "save retains lock and version label", "peer acquires latest value", "save and return releases lock"]}));
  } catch (error) {
    for (const actor of [page, ...other.pages()]) {
      console.log("Handoff state", new URL(actor.url()).pathname, await actor.getByRole("alert").allTextContents(), await actor.getByRole("status").allTextContents(),
        await actor.getByRole("button").allTextContents(), await actor.locator("aside").count());
    }
    throw error;
  } finally { await other.close(); }
}
