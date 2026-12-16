import assert from "node:assert/strict";
import { expect } from "playwright/test";

export async function verifyCreateFromAssembly({ page, origin, fixture, otherNumber }) {
  const verify = expect.configure({ timeout: 45_000 });
  const lookup = async () => {
    const result = await page.request.get(origin + "/api/pdm/boms?" + new URLSearchParams({query: otherNumber}));
    assert.ok(result.ok());
    return (await result.json()).data.groups.find(row => row.mother.number === otherNumber)?.bomId ?? null;
  };
  assert.equal(await lookup(), null);
  const query = new URLSearchParams({workId:fixture.workId,view:"assembly",returnTo:"/numbering/drawings"});
  await page.goto(origin + "/numbering/drawings/" + fixture.drawingId + "/workspace?" + query);
  const configuration = page.getByRole("combobox", { name:"目前編輯的 SOLIDWORKS 組態" });
  await verify(configuration).toBeVisible();
  assert.notEqual(await configuration.inputValue(), fixture.configuration);
  await configuration.selectOption(fixture.configuration);
  await page.getByRole("button", { name: /^開啟用料 BOM/ }).click();
  await page.locator("summary").getByText("選擇其他母件料號",{exact:true}).click();
  await page.getByRole("textbox",{name:"查找料號",exact:true}).fill(otherNumber);
  await page.getByRole("button",{name:new RegExp("^" + otherNumber + " ")}).click();
  const create = page.getByRole("button",{name:"建立用料 BOM",exact:true});
  await verify(create).toBeEnabled();
  assert.equal(await lookup(), null);
  const [created] = await Promise.all([page.waitForResponse(r => r.request().method()==="POST" && new URL(r.url()).pathname==="/api/pdm/boms"),create.click()]);
  assert.ok(created.ok());
  const {bomId,workId}=(await created.json()).data;
  const embedded = page.locator("[data-pdm-edit-page].is-embedded");
  await verify(embedded).toBeVisible();
  const read = await page.request.get(origin+"/api/pdm/boms/"+bomId+"?"+new URLSearchParams({kind:"work",id:workId}));
  assert.ok(read.ok());
  const {data} = await read.json();
  assert.equal(data.label,"0.1");
  assert.equal(data.payload.source.configuration,fixture.configuration);
  const paired=data.payload.lines.find(row=>row.number==="A0030-P01");
  assert.ok(paired?.partId);
  assert.equal(paired.quantity,"4");
  const pending=data.payload.lines.find(row=>!row.partId && row.included);
  assert.ok(pending);
  const card=embedded.getByTestId(pending.id);
  await verify(card).toBeVisible();
  await card.getByRole("button",{name:/^開啟明細 /}).first().click();
  await verify(embedded.getByRole("complementary",{name:"BOM 用料明細"})).toContainText("待指定料號");
  await page.getByRole("button",{name:"返回組立圖",exact:true}).click();
  await verify(configuration).toHaveValue(fixture.configuration);
  console.log("PASS: selected nondefault CAD configuration, view never creates, explicit create imports matched quantity and flags unassigned material");
}
