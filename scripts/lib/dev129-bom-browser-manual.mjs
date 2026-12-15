import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect } from "playwright/test";

export async function verifyManualBom({ browser, page, origin, motherNumber, childNumber }) {
  const verify = expect.configure({ timeout: 45_000 });
  const list = "/numbering/assembly-boms";
  const button = (actor, name) => actor.getByRole("button", { name, exact: true });
  async function mutate(actor, method, path, action) {
    const [response] = await Promise.all([
      actor.waitForResponse(r => r.request().method() === method && new URL(r.url()).pathname === path),
      action.click()
    ]);
    const result = await response.json();
    assert.ok(response.ok(), method + " " + path + " " + (result.error?.message ?? response.status()));
    return result.data;
  }
  const reviewerContext = await browser.newContext();
  try {
    const reviewer = await reviewerContext.newPage();
    await reviewer.goto(origin + "/login?returnTo=" + encodeURIComponent(list));
    await button(reviewer, "PDM 本機系統管理員").click();
    await reviewer.waitForURL(url => url.pathname === list);
    const search = page.getByRole("textbox", { name: "搜尋母件料號或品名" });
    await search.fill(motherNumber);
    const create = button(page, "建立用料 BOM");
    await verify(create).toBeVisible();
    await verify(page.getByRole("row").filter({ hasText: motherNumber })).toHaveCount(0);
    const { bomId, workId } = await mutate(page, "POST", "/api/pdm/boms", create);
    await page.waitForURL(url => url.searchParams.get("id") === workId);
    const root = "/api/pdm/boms/" + bomId;
    const work = root + "/works/" + workId;
    const read = async (kind, id) => {
      const response = await page.request.get(origin + root + "?" + new URLSearchParams({kind, id}));
      assert.ok(response.ok());
      return (await response.json()).data;
    };
    const blank = await read("work", workId);
    assert.equal(blank.label, "0.1");
    assert.equal(blank.payload.lines.length, 0);
    assert.equal(blank.payload.source, null);
    await button(page, "加入用料").click();
    const field = label => page.getByRole("textbox", { name: label, exact: true });
    await field("用料名稱").fill("潤滑脂");
    await field("用量").fill("2.5");
    await field("單位").fill("g");
    await mutate(page, "PATCH", work, button(page, "儲存"));
    const [incomplete] = (await read("work", workId)).payload.lines;
    assert.equal(incomplete.name, "潤滑脂");
    assert.equal(incomplete.origin, "manual");
    assert.equal(incomplete.partId, null);
    const back = button(page, "返回上一個工作清單");
    await back.click();
    await page.waitForURL(url => url.pathname === list);
    await search.fill(motherNumber);
    await page.getByRole("row").filter({hasText: motherNumber}).first().click();
    await page.waitForURL(url => url.searchParams.get("id") === workId);
    await page.locator("summary").getByText("送審", {exact:true}).click();
    await page.getByLabel("發行目的").selectOption("formal");
    await button(page, "送出審核").click();
    const lookup = field("查找料號");
    await verify(lookup).toBeFocused();
    await lookup.fill(childNumber);
    await page.getByRole("button", {name: new RegExp("^" + childNumber + " ")}).click();
    await mutate(page, "PATCH", work, button(page, "儲存"));
    const [matched] = (await read("work", workId)).payload.lines;
    assert.equal(matched.id, incomplete.id);
    assert.equal(matched.parentId, incomplete.parentId);
    assert.equal(matched.origin, "manual");
    assert.equal(matched.quantity, "2.5");
    assert.equal(matched.unit, "g");
    assert.equal(matched.number, childNumber);
    const sent = await mutate(page, "POST", work + "/submit", button(page, "送出審核"));
    const specific = (kind, id) => origin + list + "/workspace?" + new URLSearchParams({bomId, kind, id});
    await reviewer.goto(specific("review", sent.reviewId));
    const result = await mutate(reviewer, "POST", root + "/reviews/" + sent.reviewId + "/decision", button(reviewer, "核准並發行"));
    const issued = await read("revision",result.revisionId);
    assert.equal(issued.status, "formal");
    assert.equal(issued.label, "1");
    assert.ok(issued.readonly);
    await page.goto(specific("revision",result.revisionId));
    const [download] = await Promise.all([page.waitForEvent("download"),page.getByRole("link",{name:"下載此版 BOM"}).click()]);
    const csv = await readFile(await download.path(), "utf8");
    assert.ok(csv.includes(childNumber) && csv.includes("2.5"));
    console.log("PASS: independent blank BOM, manual unnumbered line, missing-field focus, same-row matching, formal issue and exact revision CSV");
  } finally { await reviewerContext.close(); }
}
