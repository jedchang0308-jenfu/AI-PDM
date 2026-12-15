import assert from "node:assert/strict";
import { expect } from "playwright/test";

export async function verifyBomReview({browser, page, origin, bomId, workId, childId, formalEligible = false}) {
  const verify = expect.configure({timeout: 30_000});
  const list = "/numbering/assembly-boms";
  const root = "/api/pdm/boms/" + encodeURIComponent(bomId);
  const workspace = (kind, id) => origin + list + "/workspace?" + new URLSearchParams({bomId, kind, id});
  async function read(actor, path) {
    const response = await actor.request.get(origin + path);
    const body = await response.json();
    assert.equal(response.status(), 200, path + " " + (body.error?.code ?? ""));
    return body.data;
  }
  async function command(actor, path, button, expected = 200) {
    const [response] = await Promise.all([
      actor.waitForResponse(r => new URL(r.url()).pathname === path && r.request().method() === "POST"),
      button.click()
    ]);
    const body = await response.json();
    assert.equal(response.status(), expected, path + " " + (body.error?.message ?? ""));
    return body;
  }
  const reviewerContext = await browser.newContext();
  try {
    const reviewer = await reviewerContext.newPage();
    await reviewer.goto(origin + "/login?returnTo=" + encodeURIComponent(list));
    await reviewer.getByRole("button", {name:"PDM 本機系統管理員", exact:true}).click();
    await reviewer.waitForURL(url => url.pathname === list);
    await page.goto(workspace("work",workId));
    const before = await read(page,root + "?" + new URLSearchParams({kind:"work",id:workId}));
    assert.equal(before.status,"editing");
    await verify(page.getByRole("button",{name:"儲存",exact:true})).toBeVisible();
    const excluded = before.payload.lines.find(l => l.included === false);
    assert.ok(excluded);
    const filter = page.getByRole("checkbox",{name:"顯示未納入項目"});
    await verify(page.getByTestId(excluded.id)).toHaveCount(0);
    await filter.check();
    await verify(page.getByTestId(excluded.id)).toBeVisible();
    await filter.uncheck();
    const submit = async (id, label) => {
      const group = page.locator("details").filter({has: page.locator("summary").getByText("送審",{exact:true})});
      await group.locator("summary").click();
      return (await command(page,root + "/works/" + id + "/submit",group.getByRole("button",{name:label,exact:true}))).data;
    };
    const submitted = await submit(workId,"送出審核");
    const reviewId = submitted.reviewId, reviewApi = root + "/reviews/" + reviewId;
    const initial = await read(page,reviewApi);
    assert.equal(initial.label,before.label);
    assert.ok(initial.readonly);
    await reviewer.goto(workspace("review",reviewId));
    const reason = "請核對 " + before.payload.mother.number + " 下的 " + before.payload.lines.find(l => l.id === childId).number + " 用量";
    await reviewer.getByPlaceholder("需更正的父件、料號及原因").fill(reason);
    await command(reviewer,reviewApi + "/decision",reviewer.getByRole("button",{name:"退回更正",exact:true}));
    const returned = await read(page,reviewApi);
    assert.equal(returned.status,"returned");
    assert.equal(returned.label,initial.label);
    await page.goto(workspace("work",returned.review.editableWorkId));
    await verify(page.getByRole("button",{name:"儲存",exact:true})).toBeVisible();
    await page.getByTestId(childId).locator(":scope > div").getByRole("button",{name:/^開啟明細 /}).click();
    const quantity = page.getByRole("textbox",{name:"用量",exact:true});
    const prior = await quantity.inputValue(), next = prior === "6" ? "5" : "6";
    await quantity.fill(next);
    const again = await submit(returned.review.editableWorkId,"更正後重送");
    assert.equal(again.reviewId,reviewId);
    const previous = await read(page,reviewApi + "?attempt=1"), current = await read(page,reviewApi);
    assert.equal(previous.payload.lines.find(l=>l.id===childId).quantity,prior);
    assert.equal(current.payload.lines.find(l=>l.id===childId).quantity,next);
    assert.equal(current.reviewAttempt,2);
    assert.equal(current.label,before.label);
    assert.ok(current.review.opinions.some(o => o.detail?.reason===reason));
    await reviewer.goto(workspace("review",reviewId));
    const issued = (await command(reviewer,reviewApi + "/decision",reviewer.getByRole("button",{name:"核准並發行",exact:true}))).data;
    const issuedView = await read(page,root + "?" + new URLSearchParams({kind:"revision",id:issued.revisionId}));
    assert.equal(issuedView.status,"research");
    assert.ok(issuedView.readonly);
    assert.equal(issuedView.label,before.label);
    console.log("PASS: excluded rows, research submission, return, same-label correction, both frozen attempts, research issue");
    await page.goto(workspace("revision",issued.revisionId));
    await verify(page.getByRole("button",{name:"建立修訂草稿"})).toBeVisible();
    await verify(page.getByRole("button",{name:"儲存",exact:true})).toHaveCount(0);
    const formalPath = root + "/revisions/" + issued.revisionId + "/submit";
    if (!formalEligible) {
      const rejected = await command(page,formalPath,page.getByRole("button",{name:"送正式審核"}),422);
      assert.ok(rejected.error.issues.some(issue => issue.field === "mother"));
      console.log("PASS: draft mother can issue a research BOM; formal submission reports the missing mother release");
    } else {
      const sendFormal = () => command(page,formalPath,page.getByRole("button",{name:"送正式審核"}));
      const first = (await sendFormal()).data;
      const withdrawn = await command(page,root + "/reviews/" + first.reviewId + "/withdraw",page.getByRole("button",{name:"撤回送審"}));
      assert.equal(withdrawn.data.status,"withdrawn");
      await page.goto(workspace("revision",issued.revisionId));
      const second = (await sendFormal()).data;
      await reviewer.goto(workspace("review",second.reviewId));
      const formal = (await command(reviewer,root + "/reviews/" + second.reviewId + "/decision",reviewer.getByRole("button",{name:"核准並發行"}))).data;
      const effective = await read(page,root+"?"+new URLSearchParams({kind:"revision",id:formal.revisionId}));
      assert.equal(effective.label,"1"); assert.equal(effective.status,"formal"); assert.ok(effective.readonly);
      console.log("PASS: formal withdrawal consumes no number and final approval issues formal version 1");
    }
  } finally { await reviewerContext.close(); }
}
