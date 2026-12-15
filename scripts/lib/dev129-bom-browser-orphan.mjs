import assert from "node:assert/strict";
import { expect } from "playwright/test";

export async function verifyCadOrphan({page,origin,bomId,workId}) {
  const check=expect.configure({timeout:45_000});
  const root=origin+"/api/pdm/boms/"+bomId;
  const read=async()=>{const r=await page.request.get(root+"?"+new URLSearchParams({kind:"work",id:workId}));assert.ok(r.ok());return (await r.json()).data;};
  const before=await read();
  const manual=before.payload.lines.find(l=>l.origin==="manual");
  const parent=before.payload.lines.find(l=>l.id===manual.parentId);
  const alternate=before.payload.lines.find(l=>l.partId&&l.id!==parent.id);
  assert.ok(parent&&alternate);
  await page.goto(origin+"/numbering/assembly-boms/workspace?"+new URLSearchParams({bomId,kind:"work",id:workId}));
  await page.getByRole("button",{name:"查看用料差異",exact:true}).click();
  for(const name of [parent.number,"定位銷"]){
    await page.getByRole("group",{name:"處理 "+name,exact:true}).getByRole("radio",{name:"採用 CAD",exact:true}).check();
  }
  const [saved]=await Promise.all([page.waitForResponse(r=>r.request().method()==="POST"&&r.url()===root+"/works/"+workId+"/cad"),page.getByRole("button",{name:"套用並儲存",exact:true}).click()]);
  assert.ok(saved.ok());
  const changed=await read(),orphan=changed.payload.lines.find(l=>l.id===manual.id);
  assert.equal(changed.payload.lines.some(l=>l.id===parent.id),false);
  assert.equal(changed.payload.lines.filter(l=>l.origin==="cad"&&l.name==="定位銷").length,1);
  assert.deepEqual([orphan.parentId,orphan.quantity],[parent.id,manual.quantity]);
  await page.getByTestId(manual.id).getByRole("button",{name:/^開啟明細 /}).first().click();
  const detail=page.getByRole("complementary",{name:"BOM 用料明細"});
  await check(detail.getByLabel("加入至").locator("option:checked")).toHaveText("原父件已移除，請重新指定");
  await detail.getByLabel("加入至").selectOption(alternate.id);
  const [fixed]=await Promise.all([page.waitForResponse(r=>r.request().method()==="PATCH"&&r.url()===root+"/works/"+workId),page.getByRole("button",{name:"儲存",exact:true}).click()]);
  assert.ok(fixed.ok());
  await page.reload();
  await check(page.getByRole("button",{name:"查看用料差異",exact:true})).toHaveCount(0);
  const final=(await read()).payload.lines.find(l=>l.id===manual.id);
  assert.deepEqual([final.parentId,final.quantity],[alternate.id,manual.quantity]);
  console.log("PASS: added CAD item, removed parent, retained orphan manual quantity, explicit parent repair persists");
}
