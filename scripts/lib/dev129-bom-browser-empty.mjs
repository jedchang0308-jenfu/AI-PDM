import assert from "node:assert/strict";
import { expect } from "playwright/test";

export async function verifyEmptyBom({browser,page,origin}) {
  const check=expect.configure({timeout:45_000});
  const list="/numbering/assembly-boms";
  const button=(actor,name)=>actor.getByRole("button",{name,exact:true});
  async function command(actor,method,path,action){
    await check(action).toBeEnabled();
    const [response]=await Promise.all([
      actor.waitForResponse(r=>r.request().method()===method&&new URL(r.url()).pathname===path),
      action.click(),
    ]);
    const result=await response.json();
    assert.ok(response.ok(),method+" "+path+" "+(result.error?.message??response.status()));
    return result.data;
  }
  const reviewerContext=await browser.newContext();
  try{
    const reviewer=await reviewerContext.newPage();
    await reviewer.goto(origin+"/login?returnTo="+encodeURIComponent(list));
    await button(reviewer,"PDM 本機系統管理員").click();
    await reviewer.waitForURL(url=>url.pathname===list);
    for(const [motherNumber,excluded] of [["A0030-P01",false],["A0033-P01",true]]){
      await page.goto(origin+list);
      await page.getByRole("textbox",{name:"搜尋母件料號或品名"}).fill(motherNumber);
      const created=await command(page,"POST","/api/pdm/boms",button(page,"建立用料 BOM"));
      const root="/api/pdm/boms/"+created.bomId;
      await page.waitForURL(url=>url.searchParams.get("id")===created.workId);
      const read=async selector=>{
        const r=await page.request.get(origin+root+"?"+new URLSearchParams(selector));
        assert.ok(r.ok());return (await r.json()).data;
      };
      await check(button(page,"加入用料")).toBeEnabled();
      if(excluded){
        await button(page,"加入用料").click();
        const detail=page.getByRole("complementary",{name:"BOM 用料明細"});
        await detail.getByRole("textbox",{name:"用料名稱",exact:true}).fill("圖檔保留的治具");
        await detail.getByRole("radio",{name:"不納入",exact:true}).check();
        await command(page,"PATCH",root+"/works/"+created.workId,button(page,"儲存"));
      }
      const submit=page.locator("details").filter({has:page.locator("summary").getByText("送審",{exact:true})});
      await submit.locator("summary").click();
      await submit.getByLabel("發行目的").selectOption("formal");
      await button(submit,"送出審核").click();
      const declaration=submit.getByRole("checkbox",{name:"本母件無下階用料"});
      await check(declaration).toBeFocused();
      assert.ok(!(await read({kind:"work",id:created.workId})).reviewId);
      await declaration.check();
      const sent=await command(page,"POST",root+"/works/"+created.workId+"/submit",button(submit,"送出審核"));
      await reviewer.goto(origin+list+"/workspace?"+new URLSearchParams({bomId:created.bomId,kind:"review",id:sent.reviewId}));
      const issued=await command(reviewer,"POST",root+"/reviews/"+sent.reviewId+"/decision",button(reviewer,"核准並發行"));
      const revision=await read({kind:"revision",id:issued.revisionId});
      assert.equal(revision.payload.noChildrenConfirmed,true);
      assert.equal(revision.payload.lines.filter(line=>line.included).length,0);
      assert.equal(revision.payload.lines.length,excluded?1:0);
      assert.ok(revision.readonly);
    }
    console.log("PASS: empty and all-excluded BOM require explicit declaration, then publish zero included lines with frozen declaration");
  }finally{await reviewerContext.close();}
}
