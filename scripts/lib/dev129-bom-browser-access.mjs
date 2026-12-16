import assert from "node:assert/strict";
import { expect } from "playwright/test";

// The fixture owner assigns the second local engineer to another project before
// launch and revokes the first engineer after the granted-read checkpoint.
export async function verifyBomReadScopes({browser,page,origin,fixture,bomId,workId}) {
  const url = origin + "/api/pdm/boms/" + encodeURIComponent(bomId) + "?" + new URLSearchParams({kind:"work",id:workId});
  const view = await page.request.get(url);
  assert.ok(view.ok());
  const source = (await view.json()).data.payload.source;
  const entry = origin + "/api/pdm/boms/assembly-entry?" + new URLSearchParams({packageId:source.packageId,configuration:source.configuration});
  const list = origin + "/api/pdm/boms?" + new URLSearchParams({query:fixture.motherNumber});
  const paths = [url,entry,list];
  for (const path of paths) assert.ok((await page.request.get(path)).ok());
  const otherContext=await browser.newContext();
  try {
    const other=await otherContext.newPage();
    await other.goto(origin+"/login?returnTo=%2Fnumbering%2Fassembly-boms");
    await other.getByRole("button",{name:"PDM 第二位測試研發",exact:true}).click();
    await other.waitForURL(u=>u.pathname==="/numbering/assembly-boms");
    for(const path of paths) {
      const denied=await other.request.get(path);
      assert.ok([403,404].includes(denied.status()),"Unexpected project-scoped status "+denied.status());
      assert.ok(!(await denied.text()).includes(fixture.motherNumber));
    }
    const scopedDrawer = origin + "/numbering/assembly-boms/workspace?" + new URLSearchParams({bomId,kind:"work",id:workId});
    await other.goto(scopedDrawer);
    await expect(other.getByRole("alert").first()).toBeVisible();
    await expect(other.getByRole("button",{name:"儲存",exact:true})).toHaveCount(0);
    console.log("CHECKPOINT: revoke isolated engineer now");
    await expect.poll(async()=> (await page.request.get(url)).status(),{timeout:45_000}).toBe(401);
    for (const path of paths) {
      const revoked=await page.request.get(path);
      assert.equal(revoked.status(),401);
      assert.ok(!(await revoked.text()).includes(fixture.motherNumber));
    }
    console.log("PASS: known authorized work, cross-project direct and assembly lookups deny, revoked session cannot read either entry");
  } finally { await otherContext.close(); }
}
