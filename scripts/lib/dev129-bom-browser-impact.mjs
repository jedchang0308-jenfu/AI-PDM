import { stabilizeNextDevelopmentUpdates } from "./dev134-next-browser-stability.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect } from "playwright/test";

// The isolated fixture owner advances the input named at each checkpoint.
// Readback through the business API fences each following browser action.
export async function verifyReviewedImpact({browser,page,origin,bomId,workId}) {
  async function fixtureStep(name) {
    assert.ok(process.send, "This scenario requires its isolated fixture owner");
    const reply=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error("No fixture acknowledgement")),15000);process.once("message",msg=>{clearTimeout(timer);if(msg.completed===name)resolve();else reject(Error(msg.failure||"Wrong fixture acknowledgement"));});});
    process.send(name);await reply;
  }
  const check=expect.configure({timeout:45_000});
  const api=origin+"/api/pdm/boms/"+bomId;
  const link=(kind,id)=>origin+"/numbering/assembly-boms/workspace?"+new URLSearchParams({bomId,kind,id});
  const read=async(path)=>{const r=await page.request.get(api+path);assert.ok(r.ok());return (await r.json()).data;};
  const work=()=>read("?"+new URLSearchParams({kind:"work",id:workId}));
  async function click(actor,path,button,status=200){
    await check(button).toBeEnabled();
    const [r]=await Promise.all([actor.waitForResponse(r=>r.request().method()==="POST"&&r.url()===api+path),button.click()]);
    const body=await r.json();
    assert.equal(r.status(),status,body.error?.message);
    return body;
  }
  const button=(actor,name)=>actor.getByRole("button",{name,exact:true});
  const reviewContext=await browser.newContext();
  await stabilizeNextDevelopmentUpdates(reviewContext);
  try {
    const approver=await reviewContext.newPage();
    await approver.goto(origin+"/login?returnTo=%2Fapprovals");
    await button(approver,"PDM 本機系統管理員").click();
    await approver.waitForURL(u=>u.pathname==="/approvals");
    await page.goto(link("work",workId));
    const submit=async(label,status)=>{
      const menu=page.locator("details").filter({has:page.locator("summary").getByText("送審",{exact:true})});
      if(!await menu.getByLabel("發行目的").isVisible())await menu.locator("summary").click();
      if(await menu.getByLabel("發行目的").isEnabled())await menu.getByLabel("發行目的").selectOption("formal");
      return click(page,"/works/"+workId+"/submit",button(menu,label),status);
    };
    const existing=await work();
    const cad=existing.payload.lines.find(row=>row.origin==="cad"&&row.number==="A0033-P01");
    const manual=existing.payload.lines.find(row=>row.origin==="manual"&&row.number===cad.number);
    assert.ok(manual.parentId && !cad.parentId);
    const denied=await submit("送出審核",422);
    assert.ok(denied.error.issues.some(i=>i.lineId===cad.id));
    await check(page.getByRole("complementary",{name:"BOM 用料明細"})).toContainText("料號尚未發行");
    await fixtureStep("release scoped child");

    const sent=(await submit("送出審核",200)).data;
    const review="/reviews/"+sent.reviewId;
    await fixtureStep("advance current CAD");
    await check.poll(async()=>(await read(review)).review.cadAfterSubmission.changes.length).toBeGreaterThan(0);
    await approver.goto(link("review",sent.reviewId));
    await check(approver.getByText(/送審後 CAD 有變更/)).toBeVisible();
    const reason="母件 A0054-P01 直屬的 A0033-P01 請採用 CAD 3 件，A0030-P01 下的同料號保留人工用量";
    await approver.getByPlaceholder("需更正的父件、料號及原因").fill(reason);
    await click(approver,review+"/decision",button(approver,"退回更正"));
    await page.goto(link("work",workId));
    await button(page,"查看用料差異").click();
    const group=page.getByRole("group",{name:"處理 A0033-P01",exact:true});
    await group.getByRole("radio",{name:"採用 CAD",exact:true}).check();
    await click(page,"/works/"+workId+"/cad",button(page,"套用並儲存"));
    const again=(await submit("更正後重送",200)).data;
    assert.equal(again.reviewId,sent.reviewId);
    const first=await read(review+"?attempt=1"), latest=await read(review);
    const qty=(view,id)=>view.payload.lines.find(row=>row.id===id).quantity;
    assert.equal(first.label,latest.label);
    assert.deepEqual([qty(first,cad.id),qty(latest,cad.id)],["2","3"]);
    assert.equal(qty(first,manual.id),qty(latest,manual.id));
    assert.ok(latest.review.opinions.some(opinion=>opinion.detail?.reason===reason));
    await approver.goto(link("review",sent.reviewId));
    const issued=(await click(approver,review+"/decision",button(approver,"核准並發行"))).data;
    await page.goto(link("revision",issued.revisionId));
    const download=async()=>{
      const [file]=await Promise.all([page.waitForEvent("download"),page.getByRole("link",{name:"下載此版 BOM"}).click()]);
      return readFile(await file.path());
    };
    const before=await download();
    assert.ok(before.toString("utf8").includes("A0033-P01"));
    await fixtureStep("change isolated drawing relation");
    const relation=async()=>{const r=await page.request.get(origin+"/api/pdm/boms/assembly-entry?"+new URLSearchParams({packageId:existing.payload.source.packageId,configuration:existing.payload.source.configuration}));assert.ok(r.ok());return (await r.json()).data.mothers.length;};
    await check.poll(relation).toBeGreaterThan(1);
    await page.reload();
    assert.deepEqual(await download(),before);
    console.log("PASS: draft child blocked, submitted CAD difference, reviewed same part under two parents, immutable attempts, historical download after drawing relation changed");
  } finally {await reviewContext.close();}
}
