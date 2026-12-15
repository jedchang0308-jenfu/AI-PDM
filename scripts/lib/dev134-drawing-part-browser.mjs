import assert from "node:assert/strict";
import { expect } from "playwright/test";

export async function verifyDrawingAndPart({ browser, page, origin, fixture, part }) {
  const verify = expect.configure({timeout: 45_000});
  const drawLink = origin + "/numbering/drawings/" + fixture.drawingId + "/workspace?" + new URLSearchParams({workId:fixture.workId,returnTo:"/numbering/drawings"});
  const partLink = origin + "/parts/" + part.part_id + "/workspace?" + new URLSearchParams({workId:part.id,returnTo:"/parts"});
  const session = await browser.newContext();
  const peer = await session.newPage();
  // Compiling a second App Router page on this development host can reload the
  // first document. Keep both documents stable during the two-user scenario.
  for (const actor of [page, peer]) {
    await actor.routeWebSocket(url => url.host === new URL(origin).host && url.pathname === "/_next/webpack-hmr", () => {});
  }
  await page.reload();
  async function owner(actor,kind,id) {
    const result = await actor.request.get(origin+"/api/pdm/edit-sessions/"+kind+"/"+id);
    assert.ok(result.ok());
    return (await result.json()).data.editor;
  }
  const note = actor => actor.getByRole("textbox",{name:"材質帶入值",exact:true});
  const partField = actor => actor.getByRole("textbox",{name:part.part_number+" partName",exact:true});
  const back = actor => actor.getByRole("button",{name:"返回上一個工作清單",exact:true});
  async function saveName(actor,value) {
    const [write] = await Promise.all([
      actor.waitForResponse(response => new URL(response.url()).pathname === "/api/pdm/part-change-works/"+part.id && response.request().method()==="PATCH"),
      partField(actor).fill(value)
    ]);
    const body = await write.json();
    assert.equal(write.status(),200,body.error?.message);
    assert.equal(body.data.payload.partName,value);
  }
  try {

    await peer.goto(origin+"/login?returnTo=%2Fparts");
    await peer.getByRole("button",{name:"PDM 第二位測試研發",exact:true}).click();
    await peer.waitForURL(url => url.pathname === "/parts");
    // Compile both normal entry points before either tab starts an edit.
    for (const link of [partLink,drawLink]) assert.ok((await page.request.get(link)).ok());
    // Separate works can be edited simultaneously.
    await page.goto(drawLink);
    const resume = page.getByRole("button",{name:"繼續編輯",exact:true});
    await verify.poll(async () => (await note(page).isEditable().catch(()=>false)) || (await resume.isVisible())).toBe(true);
    if (await resume.isVisible()) await resume.click();
    await verify(note(page)).toBeEditable();
    await peer.goto(partLink);
    await verify(partField(peer)).toBeEditable();
    assert.notEqual((await owner(page,"drawing",fixture.workId)).id,(await owner(peer,"part",part.id)).id);
    await back(peer).click();
    await peer.waitForURL(url => url.pathname === "/parts");
    await peer.goto(drawLink);
    await verify(peer.getByText(/PDM 測試研發 正在編輯/)).toBeVisible();
    await verify(note(peer)).not.toBeEditable();
    await verify(note(page)).toBeEditable();
    const original = await note(page).inputValue();
    await note(page).fill(original+" C03");
    const drawBack = actor => actor.getByRole("button",{name:"返回圖號清單",exact:true});
    await drawBack(page).click();
    const dialog = page.getByRole("dialog",{name:"有尚未儲存的修改"});
    await dialog.getByRole("button",{name:"繼續編輯"}).click();
    await verify(note(page)).toHaveValue(original+" C03");
    await drawBack(page).click();
    await dialog.getByRole("button",{name:"放棄修改並返回"}).click();
    await page.waitForURL(url => url.pathname === "/numbering/drawings");
    assert.equal(await owner(peer,"drawing",fixture.workId),null,"Returning from drawing must release the editor");
    const takeDrawing = peer.getByRole("button",{name:"繼續編輯",exact:true});
    await takeDrawing.click({timeout:55_000});
    await verify(note(peer)).toBeEditable();
    await verify(note(peer)).toHaveValue(original);
    await drawBack(peer).click();
    await peer.waitForURL(url => url.pathname === "/numbering/drawings");
    assert.equal(await owner(peer,"drawing",fixture.workId),null);
    console.log("PASS: independent drawing and part locks, drawing read-only peer, discard and takeover");
    await page.goto(partLink);
    await verify(partField(page)).toBeEditable();
    await peer.goto(partLink);
    await verify(peer.getByText(/PDM 測試研發 正在編輯/)).toBeVisible();
    const initialName = await partField(page).inputValue();
    const changedName = initialName + " QC";
    await saveName(page,changedName);
    const before = await owner(page,"part",part.id);
    assert.ok(before);
    await back(page).click();
    await page.waitForURL(url => url.pathname === "/parts");
    const header = peer.getByRole("columnheader").filter({hasText:part.part_number});
    await header.getByRole("button",{name:"編輯",exact:true}).click({timeout:55_000});
    await verify(partField(peer)).toBeEditable();
    await verify(partField(peer)).toHaveValue(changedName);
    assert.notEqual((await owner(peer,"part",part.id)).id,before.id);
    await saveName(peer,initialName);
    await back(peer).click();
    await peer.waitForURL(url => url.pathname === "/parts");
    assert.equal(await owner(peer,"part",part.id),null);
    console.log("PASS: part work visibility, autosave, takeover with latest value, return and release");
  } catch (error) {
    console.log("Writer",new URL(page.url()).pathname,await page.getByRole("status").allTextContents(),await page.getByRole("alert").allTextContents());
    console.log("Reader",new URL(peer.url()).pathname,await peer.getByRole("status").allTextContents(),await peer.getByRole("alert").allTextContents());
    throw error;
  } finally { await session.close(); }
}
