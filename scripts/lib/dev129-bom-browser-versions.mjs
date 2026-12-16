import assert from "node:assert/strict";
import { expect } from "playwright/test";

export async function verifyBomVersions({page,origin,fixture,otherNumber}) {
  const verify=expect.configure({timeout:35_000});
  const list="/numbering/assembly-boms";
  const button=name=>page.getByRole("button",{name,exact:true});
  const buttons=name=>page.getByRole("button",{name});
  const lookup = async number => {
    const res = await page.request.get(origin+"/api/pdm/boms?"+new URLSearchParams({query:number}));
    assert.ok(res.ok()); return (await res.json()).data.groups.find(g=>g.mother.number===number);
  };
  const mother=await lookup(fixture.motherNumber), other=await lookup(otherNumber);
  const active=mother.rows.find(row=>row.status==="formal");
  assert.ok(active?.readonly && other.rows.some(row=>row.status==="formal"));
  const workspace=origin+"/numbering/drawings/"+fixture.drawingId+"/workspace?"+new URLSearchParams({workId:fixture.workId,returnTo:"/numbering/drawings"});
  await page.goto(workspace);
  await page.getByRole("tab", { name: "圖檔結構", exact: true }).click();
  await page.getByRole("button", { name: /^開啟用料 BOM/ }).click();
  const entry=page.getByRole("region",{name:"組立來源的獨立 BOM"});
  const group = number => entry.getByRole("radio",{name:new RegExp("^"+number+" ")}).locator("../..");
  const exactFormal = n=>group(n).getByRole("button",{name:/查看已發布 BOM · 1 ·/});
  const read = async (id,selector,click) => {
    const [res]=await Promise.all([page.waitForResponse(r=>{
      const url=new URL(r.url());
      return url.pathname==="/api/pdm/boms/"+id && url.searchParams.get("kind")===selector.kind && url.searchParams.get("id")===selector.id;
    }),click()]);
    assert.ok(res.ok()); return (await res.json()).data;
  };
  let view=await read(mother.bomId,active.selector,()=>exactFormal(fixture.motherNumber).click());
  assert.ok(view.readonly);
  await verify(page.locator("[data-pdm-edit-page].is-embedded").getByRole("button",{name:"儲存",exact:true})).toHaveCount(0);
  let draft=mother.rows.find(row=>row.selector.kind==="work");
  if(!draft) {
    await button("建立修訂草稿").click();
    await verify(page.locator("[data-pdm-edit-page].is-embedded").getByRole("button",{name:"儲存",exact:true})).toBeVisible();
    draft=(await lookup(fixture.motherNumber)).rows.find(row=>row.selector.kind==="work");
  }
  assert.equal(draft.label,"1.1");
  await button("選擇其他 BOM").click();
  const draftButton=group(fixture.motherNumber).getByRole("button",{name:/開啟 BOM 草稿 · 1\.1/});
  await verify(draftButton).toBeVisible();
  view=await read(mother.bomId,draft.selector,()=>draftButton.click());
  assert.equal(view.readonly,false);
  await button("選擇其他 BOM").click();
  await page.locator("summary").getByText("選擇其他母件料號",{exact:true}).click();
  await page.getByRole("textbox",{name:"查找料號",exact:true}).fill(otherNumber);
  await buttons(new RegExp("^"+otherNumber+" ")).click();
  await verify(group(fixture.motherNumber)).toBeVisible();
  const otherFormal=other.rows.find(row=>row.status==="formal");
  view=await read(other.bomId,otherFormal.selector,()=>exactFormal(otherNumber).click());
  assert.equal(view.payload.mother.number,otherNumber);assert.ok(view.readonly);
  await button("返回組立圖").click();
  await verify(page.getByRole("tab",{name:"圖檔結構",exact:true})).toHaveAttribute("aria-selected","true");
  await verify(page.getByRole("combobox",{name:"目前編輯的 SOLIDWORKS 組態"})).toHaveValue(fixture.configuration);
  await button("返回圖號清單").click();
  await page.waitForURL(u=>u.pathname==="/numbering/drawings");
  await page.goto(origin+list);
  await page.getByRole("textbox",{name:"搜尋母件料號或品名"}).fill(fixture.motherNumber);
  const rows=page.getByRole("row").filter({hasText:fixture.motherNumber});
  await verify(rows.first()).toContainText("正式");
  const result=await lookup(fixture.motherNumber);
  assert.deepEqual(result.rows.map(r=>r.status),["formal","research","editing"]);
  await verify(rows).toHaveCount(3);
  assert.equal(await page.locator("details[open]").filter({hasText:"歷史版本"}).count(),0);
  console.log("PASS: exact issued and editable selections, two mothers, source return, grouped list order and collapsed history");
}
