import assert from 'node:assert/strict';

// Drive the actual editing workspace. All API responses and all data are local to this page.
export async function checkDrawingPartSelection(page, origin, work) {
  const drawing = { id: 'd', number: 'A0001-M01', detailHref: null };
  const parts = ['01', '02', '03'].map(n => ({ id: 'p' + n, number: 'A0001-P' + n, detailHref: null }));
  const cell = part => ({ drawingNumberId: drawing.id, drawingNumber: drawing.number,
    partNumberId: part.id, partNumber: part.number, relationType: 'manufacturing_basis' });
  const matrix = { rootId: 'root', rootCode: 'A0001', matrixEtag: 'initial', drawings: [drawing], parts, cells: [cell(parts[2])] };
  const candidate = { id: 'cad-property', fieldKey: 'part_number', fieldLabel: '料號', category: 'identity_relation',
    proposedValue: parts[0].number, confidenceBand: 'high', reviewState: 'proposed', proposedOwnerId: null,
    proposedOwnerType: null, observations: [{ id:'property', sourceId:'native', rawValue:parts[0].number }] };
  const session = { id: 'session', sourceContextId: 'revision', sourceContextType: 'drawing_revision',
    sourceAssetIds: ['native','model'], status: 'review_ready', rowVersion: 1,
    sources: [{id:'native',fileAssetId:'native',fileName:'A0001-M01.SLDDRW',sourceRole:'drawing_2d'},
      {id:'model',fileAssetId:'model',fileName:'A0001-M01.SLDPRT',sourceRole:'cad_3d'}], candidates: [candidate] };
  const patches = [];
  let stale = false;
  let reloadUnavailable = false;
  await page.route('**/api/pdm/drawing-revision-works/work', route => reloadUnavailable
    ? route.fulfill({status:503,json:{error:'Temporarily unavailable'}})
    : route.fulfill({json:{data:{...work,relationMatrix:matrix},meta:{contractToken:'contract'}}}));
  await page.route('**/api/numbering/**/recognition-session', route => route.fulfill({json:{session}}));
  await page.route('**/api/numbering/recognition-sessions/session', route => route.fulfill({json:{session}}));
  await page.route(url => url.pathname === '/api/pdm/relations/root/matrix', async route => {
    if (route.request().method() === 'PATCH') {
      if (stale) return route.fulfill({status:409,json:{error:'WORKBENCH_ROW_VERSION_CONFLICT'}});
      const { changes, selection } = route.request().postDataJSON();
      patches.push(changes);
      assert.equal(route.request().headers()['if-match'],'"' + matrix.matrixEtag + '"');
      for (const change of changes) {
        matrix.cells = matrix.cells.filter(row => row.partNumberId !== change.partNumberId);
        if (change.relationType) matrix.cells.push({...cell(parts.find(part => part.id === change.partNumberId)),relationType:change.relationType});
      }
      matrix.matrixEtag = 'saved-' + patches.length;
      assert.deepEqual(selection,{workId:'work', drawingNumberId:'d', rowVersion:work.rowVersion,
        partId:['p02','p03',null][patches.length - 1]});
      work.rowVersion++;
      work.payload = {...work.payload, recognitionPartSelection:{partId:selection.partId}};
    }
    await route.fulfill({json:{data:matrix}});
  });
  await page.goto(origin + '/?part-sync=1&view=two-d');
  const input = page.getByLabel('料號', {exact:true});
  await page.waitForFunction(() => document.querySelector('input[list]')?.value === 'A0001-P01');
  await page.getByRole('tab',{name:/圖料關聯/}).click();
  const matrixCell = index => page.getByRole('cell',{name:new RegExp(parts[index].number + ' 與 ' + drawing.number)});
  assert.match(await matrixCell(0).innerText(),/製造/);
  assert.match(await matrixCell(2).innerText(),/製造/);
  await input.fill('A9999-P01');
  await page.getByText('本根號找不到此料號。',{exact:true}).waitFor();
  assert.match(await matrixCell(0).innerText(),/製造/);
  await input.fill('A0001-P');
  assert.match(await matrixCell(0).innerText(),/製造/);
  await input.dispatchEvent('compositionstart');
  await input.fill('A0001-P02');
  assert.match(await matrixCell(0).innerText(),/製造/);
  await input.dispatchEvent('compositionend',{data:'02'});
  assert.match(await matrixCell(1).innerText(),/製造/);
  assert.match(await matrixCell(0).innerText(),/—/);
  assert.equal(await input.evaluate(el => document.activeElement === el),true);
  await page.getByRole('button',{name:'A0001-P03',exact:true}).click();
  assert.equal(await input.inputValue(),'A0001-P03');
  await input.fill('A0001-P02');
  assert.match(await matrixCell(2).innerText(),/—/);
  await input.fill('');
  assert.match(await matrixCell(1).innerText(),/—/);
  await input.fill('A0001-P02');
  await page.getByRole('tab',{name:'2D 圖面'}).click();
  assert.equal(await input.inputValue(),'A0001-P02');
  assert.equal(await page.getByRole('button',{name:/來源 · A0001-P01/}).count(),1);
  assert.equal(patches.length,0);
  await Promise.all([page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/matrix') && response.request().method()==='GET'),
    page.getByRole('button',{name:'儲存',exact:true}).click()]);
  await page.getByRole('tab',{name:/圖料關聯/}).click();
  assert.deepEqual(patches,[[{drawingNumberId:'d',partNumberId:'p02',relationType:'manufacturing_basis'},
    {drawingNumberId:'d',partNumberId:'p03',relationType:null}]]);
  assert.match(await matrixCell(1).innerText(),/製造/);
  assert.equal(await input.inputValue(),'A0001-P02');
  await page.reload();
  await page.waitForFunction(() => document.querySelector('input[list]')?.value === 'A0001-P02');
  await page.getByRole('button',{name:/來源 · A0001-P01/}).waitFor();
  assert.match(await matrixCell(0).innerText(),/—/);
  assert.equal(await input.inputValue(),'A0001-P02');
  const save = page.getByRole('button',{name:'儲存',exact:true});
  async function saveAndReadBack() {
    await Promise.all([page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/matrix') && response.request().method()==='GET'),save.click()]);
    await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(button =>
      button.textContent.trim() === '儲存' && button.disabled));
  }
  await matrixCell(2).getByRole('button').click();
  assert.equal(await input.inputValue(),'A0001-P03');
  await saveAndReadBack();
  await input.fill('');
  assert.match(await matrixCell(1).innerText(),/製造/);
  await page.getByRole('tab',{name:'2D 圖面'}).click();
  await saveAndReadBack();
  await page.reload();
  await page.getByRole('button',{name:/來源 · A0001-P01/}).waitFor();
  assert.equal(await input.inputValue(),'');
  await page.getByRole('tab',{name:/圖料關聯/}).click();
  assert.match(await matrixCell(1).innerText(),/製造/);
  assert.match(await matrixCell(2).innerText(),/—/);
  assert.match(await matrixCell(0).innerText(),/—/);
  assert.deepEqual(patches.slice(1),[
    [{drawingNumberId:'d',partNumberId:'p03',relationType:'manufacturing_basis'}],
    [{drawingNumberId:'d',partNumberId:'p03',relationType:null}]
  ]);
  await input.fill('A0001-P03');
  await page.getByRole('tab',{name:'2D 圖面'}).click();
  stale = true;
  await save.click();
  const discard = page.getByRole('button',{name:'放棄草稿並載入最新資料'});
  await discard.waitFor();
  reloadUnavailable = true;
  await discard.click();
  await page.getByText('最新關聯資料目前無法載入，草稿仍保留。',{exact:true}).waitFor();
  assert.equal(await input.inputValue(),'A0001-P03');
  reloadUnavailable = false;
  await discard.click();
  await page.waitForFunction(() => document.querySelector('input[list]')?.value === '');
  assert.equal(patches.length,3);
}
