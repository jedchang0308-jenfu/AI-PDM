import assert from "node:assert/strict";
import { expect } from "playwright/test";

export async function verifyDrawingReview({browser, page, origin, fixture, expectedKind, expectedBomState, expectedBomUnavailable = false}) {
  const check = expect.configure({timeout:45_000});
  const reviewerContext = await browser.newContext();
  const drawPath = "/api/pdm/drawing-revision-works/" + fixture.workId;
  const bomPath = "/api/pdm/boms?query=" + encodeURIComponent(fixture.motherNumber);
  const snapshot = async () => {
    const res = await page.request.get(origin + bomPath);
    if (expectedBomUnavailable) {
      assert.ok(res.status() >= 500, "Expected isolated BOM storage outage, got " + res.status());
      return [];
    }
    assert.ok(res.ok());
    return (await res.json()).data.groups;
  };
  try {
    const reviewer = await reviewerContext.newPage();
    await reviewer.goto(origin+"/login?returnTo=%2Fapprovals");
    await reviewer.getByRole("button",{name:"PDM 本機系統管理員",exact:true}).click();
    await reviewer.waitForURL(url=>url.pathname==="/approvals");
    const before = await snapshot();
    if (expectedKind) {
      const current = await page.request.get(origin + drawPath);
      assert.ok(current.ok());
      const work = (await current.json()).data;
      assert.equal(work.targetKind, expectedKind);
      assert.equal(work.revisionId, fixture.revisionId);
      const lease = await page.request.get(origin + "/api/pdm/edit-sessions/drawing/" + fixture.workId);
      assert.ok(lease.ok(), "Drawing lease read: " + lease.status());
      const group = before.find(item => item.mother.number === fixture.motherNumber);
      if (expectedBomState === "absent") assert.ok(!group?.bomId);
      if (expectedBomState === "published") assert.ok(group.rows.some(row => row.status === "formal" && row.readonly));
      if (expectedBomState === "reviewing" || expectedBomState === "returned")
        assert.ok(group.reviews.some(review => review.status === expectedBomState));
      if (expectedBomState === "incomplete") {
        const row = group.rows.find(item => item.status === "editing");
        assert.ok(row);
        const response = await page.request.get(origin + "/api/pdm/boms/" + group.bomId + "?" + new URLSearchParams(row.selector));
        assert.ok(response.ok());
        assert.ok((await response.json()).data.payload.lines.some(line => line.included && !line.partId));
      }
    }
    const workspace = "/numbering/drawings/" + fixture.drawingId + "/workspace?" + new URLSearchParams({workId:fixture.workId,returnTo:"/numbering/drawings"});
    await page.goto(origin + workspace);
    const send = page.getByRole("button",{name:/^送審(?:圖面及.*)?$/});
    const resume = page.getByRole("button",{name:/^(編輯|重新取得編輯權)$/});
    await check(send.or(resume).first()).toBeVisible();
    if (await resume.isVisible()) await resume.click();
    if (expectedKind === "formal") await check(page.getByText("正式版必要檔案已齊備",{exact:true})).toBeAttached();
    await check(send).toBeEnabled();
    const response = page.waitForResponse(r=>new URL(r.url()).pathname===drawPath+"/submit" && !new URL(r.url()).search && r.request().method()==="POST");
    await send.click();
    const sent = await response.catch(async err=>{
      console.log("Drawing submit notices",await page.getByRole("alert").allTextContents(),await page.getByRole("status").allTextContents());
      throw err;
    });
    const body=await sent.json();
    assert.ok(sent.ok(),sent.status()+" "+(body.error?.message ?? body.error?.code ?? ""));
    const id = body.data.requestId;
    assert.ok(id);
    assert.deepEqual(await snapshot(),before,"Drawing submission changed the independent BOM list");
    await reviewer.goto(origin+"/approvals/"+id);
    const approve = reviewer.getByRole("button",{name:/^核准(?:圖面及.*)?$/});
    await check(approve).toBeEnabled();
    const [decision] = await Promise.all([reviewer.waitForResponse(r=>new URL(r.url()).pathname==="/api/pdm/review-requests/"+id+"/decisions" && r.request().method()==="POST"),approve.click()]);
    const outcome=await decision.json();
    assert.ok(decision.ok(),decision.status()+" "+(outcome.error?.message ?? ""));
    assert.deepEqual(await snapshot(),before,"Drawing approval changed the independent BOM list");
    console.log("PASS: drawing submitted and approved while independent BOM selections, reviews and revisions stayed unchanged");
  } finally { await reviewerContext.close(); }
}
