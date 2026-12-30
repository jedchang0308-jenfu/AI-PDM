import assert from 'node:assert/strict'
import {boms} from './boms.mjs'
export async function select(context,origin){
 assert.equal(origin,'https://ai-pdm-stg-1055054506544.asia-east1.run.app')
 const bom='a9864d29-e5b2-4c4e-93c0-60d966edf736'
 const base=origin+'/api/pdm/boms/'+bom
 const verify=()=>boms(context,origin,'--bom-effective','05')
 await verify()
 const q=await context.newPage()
 q.setDefaultTimeout(35000)
 const btn=name=>q.getByRole('button',{name,exact:true})
 let work
 try{
  await q.goto(origin+'/numbering/assembly-boms/workspace?bomId='+bom,{waitUntil:'domcontentloaded'})
  const revision=base+'/revisions/c41dddfc-3779-49b1-8dba-efcf84616f6f/revise'
  const [r]=await Promise.all([q.waitForResponse(r=>r.url()===revision&&r.request().method()==='POST'),btn('建立修訂草稿').click()])
  assert.ok(r.ok())
  work=(await r.json()).data.workId
  assert.match(work,/^[a-f0-9-]{36}$/)
  console.log('DEV137_PICK_WORK',work)
  await q.locator('button[title^="開啟明細："]').first().click()
  const field=q.getByLabel('查找料號',{exact:true})
  for(const [query,valid,retired] of [['A0101-P05','A0101-P05'],['A0136-P0','A0136-P06','A0136-P02']]){
   const [search]=await Promise.all([q.waitForResponse(r=>r.url().startsWith(origin+'/api/numbering/search?')&&new URL(r.url()).searchParams.get('query')===query),field.fill(query)])
   assert.equal(search.status(),200)
   const parts=(await search.json()).results
   assert.equal(parts.find(p=>p.displayCode===valid)?.recordStatus,'Released')
   const option=q.getByRole('button',{name:new RegExp('^'+valid+' ')})
   await option.waitFor()
   assert.ok(await option.isEnabled())
   if(retired){
    assert.equal(parts.find(p=>p.displayCode===retired)?.recordStatus,'Obsolete')
    const count=await q.getByRole('button',{name:new RegExp('^'+retired+' ')}).count()
    console.log('DEV137_PICK_OBSOLETE_BUTTONS',count)
    assert.equal(count,0)
   }
   console.log('DEV137_PICK_ACTIVE',valid)
  }
 }finally{
  try{
   if(work){
    const cancel=btn('取消本次修訂')
    if(!await cancel.isVisible())await q.locator('summary').filter({hasText:/^更多$/}).click()
    q.once('dialog',d=>d.type()==='confirm'&&d.message().includes('A0136-P03')?d.accept():d.dismiss())
    const [r]=await Promise.all([q.waitForResponse(r=>r.url()===base+'/works/'+work+'/cancel'&&r.request().method()==='POST'),cancel.click()])
    assert.ok(r.ok())
    console.log('DEV137_PICK_CANCEL',r.status())
    await verify()
   }
  }finally{await q.close()}
 }
}
