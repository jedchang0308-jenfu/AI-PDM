import assert from "node:assert/strict";
import {expect} from "playwright/test";

export async function verifyReconnect({browser,page,origin,bomId,workId,childId,motherNumber}) {
  const enter = async actor => {
    await actor.getByRole("textbox",{name:"搜尋母件料號或品名"}).fill(motherNumber);
    await actor.getByRole("row").filter({hasText:motherNumber}).first().click();
    await actor.waitForURL(u=>u.searchParams.get("id")===workId);
  };
  const work = "/api/pdm/boms/" + bomId + "/works/" + workId;
  const peerContext = await browser.newContext();
  const verify = expect.configure({timeout:45_000});
  const button=(p,name)=>p.getByRole("button",{name,exact:true});
  const input=(p,name)=>p.getByRole("textbox",{name,exact:true});
  const open = p=>p.getByTestId(childId).locator(":scope > div").getByRole("button",{name:/^開啟明細 /}).click();
  const save = async p=>{
    const [write]=await Promise.all([p.waitForResponse(r=>r.request().method()==="PATCH" && new URL(r.url()).pathname===work),button(p,"儲存").click()]);
    assert.ok(write.ok(),"Save returned "+write.status());
    await verify(input(p,"用量")).toBeEditable();
    await verify(button(p,"儲存")).toBeDisabled();
  };
  try {
    const peer=await peerContext.newPage();
    for (const actor of [page,peer]) await actor.routeWebSocket(url => url.host === new URL(origin).host && url.pathname === "/_next/webpack-hmr", () => {});
    await page.reload();
    await peer.goto(origin+"/login?returnTo=%2Fnumbering%2Fassembly-boms");
    await button(peer,"PDM 本機系統管理員").click();
    await peer.waitForURL(u=>u.pathname==="/numbering/assembly-boms");
    await enter(page);
    await open(page);
    const quantity=input(page,"用量"), unit=input(page,"單位");
    await verify(quantity).toBeEditable();
    const original = await quantity.inputValue(), originalUnit=await unit.inputValue();
    await enter(peer);
    await verify(peer.getByText(/正在編輯，目前為唯讀/)).toBeVisible();
    await quantity.fill("0.25"); await unit.fill("g");
    await page.context().setOffline(true);
    await verify(quantity).toBeDisabled();
    await verify(button(peer,"編輯草稿")).toBeVisible({timeout:135_000});
    await button(peer,"編輯草稿").click();
    await open(peer);
    await input(peer,"用量").fill(original === "0.75" ? "0.5" : "0.75");
    await button(peer,"返回上一個工作清單").click();
    const dialog=peer.getByRole("dialog",{name:"有尚未儲存的修改"});
    const [peerWrite]=await Promise.all([peer.waitForResponse(r=>r.request().method()==="PATCH" && new URL(r.url()).pathname===work),dialog.getByRole("button",{name:"儲存並返回"}).click()]);
    assert.ok(peerWrite.ok(),"Peer save returned "+peerWrite.status());
    await peer.waitForURL(u=>u.pathname==="/numbering/assembly-boms",{waitUntil:"commit",timeout:75_000});
    await page.context().setOffline(false);
    await verify(quantity).toBeDisabled();
    await button(page,"繼續編輯").click();
    const choice=page.getByRole("button",{name:/我的輸入.*0\.25/});
    await verify(choice).toBeVisible();
    await verify(button(page,"儲存")).toBeDisabled();
    await choice.click();
    await verify(unit).toHaveValue("g");
    await verify(quantity).toHaveValue("0.25");
    await save(page);
    const res=await page.request.get(origin+"/api/pdm/boms/"+bomId+"?"+new URLSearchParams({kind:"work",id:workId}));
    const saved=(await res.json()).data.payload.lines.find(row=>row.id===childId);
    assert.equal(saved.quantity,"0.25");assert.equal(saved.unit,"g");
    await quantity.fill(original);await unit.fill(originalUnit);await save(page);
    await button(page,"返回上一個工作清單").click();
    await page.waitForURL(u=>u.pathname==="/numbering/assembly-boms");
    console.log("PASS: offline draft, real lease expiry, peer save, same-field conflict and separate unsaved unit preserved");
  } catch (reason) {
    for (const actor of [page,...peerContext.pages()]) {
      console.log("Reconnect state",new URL(actor.url()).pathname,await actor.getByRole("dialog").allTextContents(),await actor.getByRole("alert").allTextContents(),await actor.getByRole("status").allTextContents());
    }
    throw reason;
  } finally {
    await page.context().setOffline(false);
    await peerContext.close();
  }
}
