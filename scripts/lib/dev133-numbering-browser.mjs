import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {parseCanonicalRowKey} from '../../src/lib/pdm-canonical-workbench-contract.ts';

// Reuses the marked, disposable DEV132 cluster and real signed local Principal.
// All requests and navigation use the actual Next app; no network/auth stubs.
export async function checkDev133NumberingBrowser({browserReviewId,browser,cookie,origin,database,root,request}) {
  const output=path.join(root,'output/playwright/dev133');fs.mkdirSync(output,{recursive:true});
  // Compile the real dev routes before the UI's bounded permission request.
  // This is functional acceptance, not a cold-compiler latency benchmark.
  for(const endpoint of ['/numbering/drawings','/parts','/numbering/search','/numbering/create?from=drawing&goal=guided',
    '/api/production-slice/status','/api/numbering/drawings/workbench?limit=100&includePreviews=false&includeTotals=false&sort=asc',
    '/api/parts/workbench?limit=100&includePreviews=false&includeTotals=false&sort=asc','/api/numbering/permissions']) await request(endpoint);
  assert.equal((await request('/api/service-status')).result.state,'ready');
  const context=await browser.newContext({viewport:{width:1440,height:1000},hasTouch:true});
  const separator=cookie.indexOf('=');
  await context.addCookies([{name:cookie.slice(0,separator),value:cookie.slice(separator+1),url:origin,httpOnly:true,sameSite:'Strict'}]);
  const page=await context.newPage();page.setDefaultTimeout(120000);
  const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));

  page.on('response',response=>{if(response.status()>=500)pageErrors.push(response.status()+' '+new URL(response.url()).pathname);});
  if(process.env.DEV067_BROWSER==='1'){
    // Edge may request its default favicon before Next inserts the SVG link.
    // Accept only that fallback 404 after verifying the actual application icon.
    const icon=await context.request.get(origin+'/icon.svg',{maxRedirects:0});
    assert.equal(icon.status(),200);
    assert.match(icon.headers()['content-type'],/^image\/svg\+xml/);
    page.on('console',message=>{
      if(message.type()!=='error')return;
      const location=message.location().url;
      const pathname=location?.startsWith(origin+'/')?new URL(location).pathname:'';
      if(location===origin+'/favicon.ico'&&message.text()==='Failed to load resource: the server responded with a status of 404 (Not Found)')return;
      pageErrors.push(message.text().slice(0,180)+' '+pathname);
      process.stderr.write('DEV067 console error '+pathname+'\n');
    });
    page.on('requestfailed',request=>{
      const reason=request.failure()?.errorText;
      if(reason&&!reason.includes('ABORTED'))pageErrors.push(reason+' '+new URL(request.url()).pathname);
    });
  }
  const checks=[];
  const mark=value=>{checks.push(value);process.stdout.write('DEV133 '+value+'\n');};
  const count=async()=>database.queryOne(`SELECT (SELECT count(*)::int FROM part_roots WHERE company_id='company-jenfu') AS roots,
    (SELECT count(*)::int FROM part_numbers WHERE company_id='company-jenfu') AS parts,
    (SELECT count(*)::int FROM drawing_numbers WHERE company_id='company-jenfu') AS drawings`);
  async function responseForCreate(action) {
    const pending=page.waitForResponse(response=>response.request().method()==='POST'&&/\/api\/numbering\/(records|roots\/[^/]+\/(parts|drawings|drawing-part))$/u.test(new URL(response.url()).pathname));
    await action(); const response=await pending;
    const body=await response.json();assert.ok(response.ok(),`create failed ${response.status()}: ${body.code??body.error}`);return body;
  }
  const editName=async name=>{await page.getByLabel('主要名詞',{exact:true}).fill(name);await page.getByRole('button',{name:'套用此品名',exact:true}).click();};
  async function newItem({surface,name,purchased=false,reference=false,part=true}) {
    await page.goto(origin+surface,{waitUntil:'domcontentloaded',timeout:120000});
    // Wait for the initial list to settle before a route change can race its refresh.
    if(surface==='/parts'||surface==='/numbering/drawings') {
      await page.locator('.canonical-list[aria-busy="false"]').waitFor({timeout:45000});
    }
    await page.getByRole('link',{name:'建新料件及編號',exact:true}).click();
    await page.getByRole('heading',{name:'建新料件及編號',exact:true}).waitFor({timeout:45000});
    const entry=new URL(page.url());assert.equal(entry.searchParams.get('goal'),'guided');assert.equal(entry.searchParams.get('returnTo'),surface);
    assert.equal(await page.getByRole('radio',{name:'是',exact:true}).isChecked(),true);
    if(purchased) await page.getByLabel('料件類型').selectOption('purchased');
    else if(!part) await page.getByRole('radio',{name:'否',exact:true}).check();
    if (purchased) {
      const referenceChoice = page.getByRole('group', { name: /需要參考圖/u });
      assert.equal(await referenceChoice.getByRole('radio', { name: '否', exact: true }).isChecked(), true);
      if (reference) {
        await referenceChoice.getByRole('radio', { name: '是', exact: true }).check();
        await page.getByLabel('參考圖用途', { exact: true }).fill('供應商尺寸參考');
      }
    }
    await editName(name);
    const label='建立';
    await page.getByRole('button',{name:label,exact:true}).waitFor();
    const before=await count();
    const detailResponse=part?page.waitForResponse(response=>/\/api\/parts\/workbench\/cw_[^/]+$/u.test(new URL(response.url()).pathname)
      &&new URL(response.url()).searchParams.get('sections')==='primary'):null;
    const result=await responseForCreate(()=>page.getByRole('button',{name:label,exact:true}).click());
    const after=await count();
    assert.equal(after.roots-before.roots,1);assert.equal(after.parts-before.parts,part?1:0);assert.equal(after.drawings-before.drawings,purchased&&!reference?0:1);
    if(part){assert.ok(result.partRowKey);await page.waitForURL(url=>url.pathname==='/parts'&&url.searchParams.get('detail')===result.partRowKey);
      await page.locator('.pdm-detail-drawer').waitFor();
      const detail=await detailResponse;assert.equal(detail.status(),200,'new Part must actually be readable, not merely open an empty drawer');
      assert.equal((await detail.json()).data.row.code,result.partNumber.partNumber);
      const actual=await database.queryOne('SELECT canonical_entity_id FROM canonical_workbench_states WHERE id=:id',{id:parseCanonicalRowKey(result.partRowKey)});assert.equal(actual.canonical_entity_id,result.partNumber.id);
    }else{assert.ok(result.drawingWork);await page.waitForURL(url=>url.pathname.includes('/workspace')&&url.searchParams.get('workId')===result.drawingWork.workId);}
    await page.screenshot({path:path.join(output,name+'.png'),fullPage:true});
    mark(`${name}: actual codes, links and destination verified`);return result;
  }
  try {
    if (process.env.DEV067_BROWSER === '1') {
      const foreignReviewId=browserReviewId;
      assert.ok(foreignReviewId);
      const {createBrowserReview}=await import('./dev132-released-part-postgres.mjs');
      browserReviewId=await createBrowserReview(database);
      assert.ok(browserReviewId);
      const inbox=await request('/api/approvals/inbox?status=active&limit=100&domain=numbering');
      assert.equal(inbox.result.items.some(item=>item.id===foreignReviewId),false);
      const entry=inbox.result.items.find(item=>item.id===browserReviewId);
      const proof=await database.queryOne(`SELECT request_kind,reviewer_user_id IS NULL AS shared, submitted_by IS NOT NULL AS submitted,
        request_status,requires_publish,requires_model_review FROM pdm_work_review_requests WHERE id=:id`,{id:browserReviewId});
      assert.equal(proof?.request_status,'pending');
      assert.ok(entry?.ownerHref,'pending review must appear in the signed reviewer inbox '+JSON.stringify({proof,items:inbox.result.items.length,found:Boolean(entry)}));
      const owner=new URL(entry.ownerHref,origin);
      assert.equal(owner.origin,origin);
      assert.equal(owner.pathname,'/approvals/'+encodeURIComponent(browserReviewId));
      await page.goto(owner.href);
      const review=page.locator('main.canonical-review-package[data-review-schema]');
      await review.waitFor({timeout:30000});
      await review.getByRole('button',{name:'返回審核清單'}).first().waitFor({timeout:10000});
      await review.locator('.canonical-review-content').waitFor({timeout:20000});
      assert.equal(await review.locator('[role=alert]').count(),0);
      assert.equal(await review.locator('.canonical-review-content').locator('input:not([readonly]):not([disabled]),textarea:not([readonly]):not([disabled])').count(),0);
      await page.screenshot({path:path.join(output,'dev067-review.png')});
      await review.getByRole('button',{name:'返回審核清單'}).first().click();
      await page.waitForURL(url=>url.pathname==='/approvals',{timeout:15000});
      assert.equal((await database.queryOne('SELECT request_status FROM pdm_work_review_requests WHERE id=:id',
        {id:browserReviewId})).request_status,'pending');
      mark('pending review and return');
    }
    const drawing=await newItem({surface:'/numbering/drawings',name:'DEV133-drawing-only',part:false});
    await newItem({surface:'/parts',name:'DEV133-purchased',purchased:true});
    await newItem({surface:'/numbering/search',name:'DEV133-reference',purchased:true,reference:true});
    const manufactured=await newItem({surface:'/parts',name:'DEV133-manufactured'});
    const relations=await database.queryOne('SELECT count(*)::int AS count FROM drawing_part_links WHERE part_number_id=:part AND drawing_number_id=:drawing',
      {part:manufactured.partNumber.id,drawing:manufactured.drawingNumber.id});assert.equal(relations.count,1);
    const rootCode=drawing.root.rootCode;
    await page.goto(`${origin}/numbering/create?from=drawing&goal=drawing&root=${rootCode}`);
    const second=await responseForCreate(()=>page.getByRole('button',{name:'建立',exact:true}).click());
    assert.equal(second.root.rootCode,rootCode);assert.ok(second.drawingNumber.drawingNumber.endsWith('M02'));assert.ok(second.drawingWork?.workId);
    await page.waitForURL(url=>url.searchParams.get('workId')===second.drawingWork.workId);
    mark('existing root adds M02 and opens its exact work');
    for(const selectDrawing of [true,false]) {
      await page.goto(`${origin}/numbering/create?from=drawing&goal=part&root=${rootCode}`);
      const select=page.getByLabel('製造圖（選填）',{exact:true});await select.waitFor();await page.waitForFunction(()=>!document.querySelector('select')?.disabled);
      assert.equal(await select.inputValue(),'');
      if(selectDrawing)await select.selectOption(second.drawingNumber.drawingNumber);
      const before=await count();const created=await responseForCreate(()=>page.getByRole('button',{name:'建立',exact:true}).click());
      const after=await count();assert.equal(after.parts-before.parts,1);assert.equal(after.drawings-before.drawings,0);assert.equal(after.roots,before.roots);
      const links=await database.query('SELECT drawing_number_id FROM drawing_part_links WHERE part_number_id=:id',{id:created.partNumber.id});
      assert.equal(links.length,selectDrawing?1:0);if(selectDrawing)assert.equal(links[0].drawing_number_id,second.drawingNumber.id);
      await page.waitForURL(url=>url.pathname==='/parts'&&url.searchParams.get('detail')===created.partRowKey);
      mark(selectDrawing?'selected M02 only receives new Part':'blank creates only Part with zero links');
    }
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});await page.goto(`${origin}/numbering/create?from=drawing&goal=guided`);
      const trigger=page.getByRole('button',{name:'是否要建料號說明',exact:true});await trigger.focus();
      await page.getByRole('note').filter({hasText:'BOM'}).waitFor();await page.keyboard.press('Escape');
      assert.equal(await trigger.getAttribute('aria-expanded'),'false');assert.equal(await trigger.evaluate(element=>document.activeElement===element),true);
      await trigger.tap();await page.getByRole('button',{name:'關閉是否要建料號說明',exact:true}).click();
      assert.equal(await trigger.getAttribute('aria-expanded'),'false');
      const bounds=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(bounds.scroll<=bounds.width+1,'no horizontal overflow');
      await page.screenshot({path:path.join(output,`guided-${width}.png`),fullPage:true});mark(`keyboard, touch help and width ${width}`);
    }
    // Same real authenticated command replays the identical created IDs and row navigation.
    const payload={coreName:'DEV133 API replay',itemKind:'purchased',drawingRequested:false};
    const before=await count();const created=await request('/api/numbering/records',payload,201,{'idempotency-key':'dev133-api-replay'});
    const replay=await request('/api/numbering/records',payload,201,{'idempotency-key':'dev133-api-replay'});
    assert.equal(created.result.partRowKey,replay.result.partRowKey);assert.equal(created.result.partNumber.id,replay.result.partNumber.id);
    const after=await count();assert.equal(after.parts-before.parts,1);mark('signed HTTP replay returns exact original Part and canonical row');
    // Use records from this run and the signed Principal, never a copied user database.
    for (const [width, height] of [[1440,900],[1024,768],[768,1024],[390,844]]) {
      await page.setViewportSize({width,height});
      for (const [route,code] of [['/parts',manufactured.partNumber.partNumber],
        ['/numbering/drawings',manufactured.drawingNumber.drawingNumber]]) {
        assert.ok(code);
        await page.goto(origin+route,{waitUntil:'domcontentloaded'});
        await page.locator('.canonical-list[aria-busy="false"]').waitFor({timeout:45000});
        const button=page.getByRole('button',{name:code,exact:true}).first();
        await button.click({timeout:20000});
        const drawer=page.locator('.pdm-entity-detail-drawer');
        await drawer.getByText(code,{exact:false}).first().waitFor({timeout:20000});
        assert.equal(await drawer.count(),1);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
        await page.screenshot({path:path.join(output,'detail-'+route.split('/').pop()+'-'+width+'.png')});
        await page.keyboard.press('Escape');
        await drawer.waitFor({state:'hidden',timeout:10000});
        mark('detail '+route+' '+width);
      }
      if (process.env.DEV067_BROWSER === '1') {
        await page.goto(origin+'/numbering/search?query='+encodeURIComponent(manufactured.root.rootCode));
        for (const [target,code] of [['/parts',manufactured.partNumber.partNumber],
          ['/numbering/drawings',manufactured.drawingNumber.drawingNumber]]) {
          const link=page.getByRole('link',{name:code,exact:true}).first();
          await link.waitFor({timeout:15000});
          const destination=new URL(await link.getAttribute('href'),origin);
          assert.equal(destination.origin,origin);
          assert.equal(destination.pathname,target);
          assert.equal(destination.searchParams.get('query'),code);
        }
        await page.screenshot({path:path.join(output,'detail-search-'+width+'.png')});
        mark('detail /numbering/search '+width);
      }
    }
    if (process.env.DEV067_BROWSER === '1') {
      await page.setViewportSize({width:1440,height:900});
      await page.goto(origin+'/numbering/drawings');
      const list=page.locator('.canonical-table-wrap');
      const rows=list.locator('[data-canonical-workbench-row=true]');
      await rows.nth(1).waitFor({timeout:20000});
      const drawer=page.locator('.pdm-entity-detail-drawer');
      await rows.first().locator('button.canonical-row-open').click();
      await drawer.waitFor({timeout:10000});
      const key=await rows.nth(1).getAttribute('data-row-key');
      await page.keyboard.press('ArrowDown');
      await page.waitForURL(url=>url.searchParams.get('detail')===key,{timeout:10000});
      assert.equal(await drawer.count(),1);
      await page.keyboard.press('Escape');
      await drawer.waitFor({state:'hidden',timeout:10000});
      await page.waitForFunction(()=>document.activeElement.closest('.canonical-table-wrap'),null,{timeout:5000});
      await list.focus();
      await page.keyboard.press('ArrowDown');
      await list.locator('tr[aria-selected=true]').waitFor({timeout:10000});
      await page.keyboard.press('Enter');
      await drawer.waitFor({timeout:10000});
      assert.equal(await drawer.count(),1);
      await page.keyboard.press('Escape');
      await drawer.waitFor({state:'hidden',timeout:10000});
      const retired=await context.request.get(origin+'/api/pdm/entity-details/candidate%3Atest?surface=drawing',{maxRedirects:0});
      assert.equal(retired.status(),404);
      mark('keyboard and retired endpoint');
    }
    assert.deepEqual(pageErrors,[]);
    fs.writeFileSync(path.join(output,'result.json'),JSON.stringify({status:'PASS',scope:'isolated real API, database and Edge; no production or human usability acceptance',checks},null,2));
  } catch(error) {
    await page.screenshot({path:path.join(output,'failure.png'),fullPage:true}).catch(()=>{});
    fs.writeFileSync(path.join(output,'failure.json'),JSON.stringify({message:error.message,pageErrors,url:new URL(page.url()).pathname,text:(await page.locator('body').innerText()).slice(0,6000)},null,2));
    throw error;
  } finally {await context.close();}
}
