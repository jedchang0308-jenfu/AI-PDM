import assert from "node:assert/strict";
import { expect } from "playwright/test";

export async function verifyCadDecisions({page,origin,bomId,workId}) {
  const verify = expect.configure({timeout:45_000});
  const root = "/api/pdm/boms/" + bomId;
  const selector = new URLSearchParams({kind:"work",id:workId});
  const location = origin + "/numbering/assembly-boms/workspace?bomId=" + bomId + "&" + selector;
  const read = async () => {
    const res = await page.request.get(origin + root + "?" + selector);
    assert.ok(res.ok()); return (await res.json()).data;
  };
  const button = name => page.getByRole("button",{name,exact:true});
  const [adopt,keep] = ["A0030-P01","A0033-P01"];
  const match = (view, number) => view.payload.lines.find(line => line.number === number);
  const current = await read();
  if (current.status === "reviewing" && current.reviewId) {
    await page.goto(origin + "/numbering/assembly-boms/workspace?" + new URLSearchParams({bomId,kind:"review",id:current.reviewId}));
    const [withdrawn] = await Promise.all([page.waitForResponse(r => new URL(r.url()).pathname.endsWith("/withdraw") && r.request().method() === "POST"),button("撤回送審").click()]);
    assert.ok(withdrawn.ok());
  }
  const before = await read();
  assert.equal(before.status,"editing");
  await page.goto(location);
  await button("查看用料差異").click();
  await verify(page.getByRole("group",{name:"處理 " + adopt})).toBeVisible();
  await button("關閉").click();
  assert.equal((await read()).rowVersion,before.rowVersion);
  await page.locator("summary").getByText("送審",{exact:true}).click();
  await page.getByLabel("發行目的").selectOption("formal");
  const [blocked] = await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname.endsWith("/submit") && r.request().method()==="POST"),button("送出審核").click()]);
  assert.equal(blocked.status(),422);
  assert.ok((await blocked.json()).error.issues.some(issue=>issue.field==="source"));
  await verify(page.getByRole("group",{name:"處理 " + adopt}).locator("..")).toBeFocused();
  async function apply(number, decision) {
    const group=page.getByRole("group",{name:"處理 "+number});
    if (!await group.isVisible()) await button("查看用料差異").click();
    await group.getByRole("radio",{name:decision,exact:true}).check();
    const [saved]=await Promise.all([page.waitForResponse(r=>r.request().method()==="POST" && new URL(r.url()).pathname.endsWith("/cad")),button("套用並儲存").click()]);
    assert.ok(saved.ok(), "CAD decision returned "+saved.status());
  }
  await apply(adopt,"採用 CAD");
  const partial=await read();
  assert.equal(match(partial,adopt).quantity,"8");
  assert.equal(match(partial,keep).quantity,match(before,keep).quantity);
  await button("返回上一個工作清單").click();
  await page.waitForURL(url=>url.pathname==="/numbering/assembly-boms");
  await page.goto(location);
  await apply(keep,"保留現有用料");
  await verify(button("查看用料差異")).toHaveCount(0);
  const after=await read();
  assert.equal(match(after,keep).quantity,"2");
  assert.equal(match(after,adopt).id,match(before,adopt).id);
  assert.equal(after.payload.source.analysisDigest,before.payload.source.analysisDigest);
  assert.deepEqual(after.payload.lines.filter(line=>!line.included),before.payload.lines.filter(line=>!line.included));
  await page.locator("summary").getByText("送審",{exact:true}).click();
  await page.getByLabel("發行目的").selectOption("formal");
  const [ready] = await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname.endsWith("/submit") && r.request().method()==="POST"),button("送出審核").click()]);
  assert.ok(ready.ok(),"Expected formal review after both decisions");
  console.log("PASS: CAD preview preserves work, unresolved differences block review, partial adoption, retained quantity and excluded lines");
}
