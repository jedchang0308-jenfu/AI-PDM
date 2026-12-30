import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'

// Checks the evidence index, never substitutes for running the business scenarios.
const rows=readFileSync(new URL('./STG.md',import.meta.url),'utf8').split(/\r?\n/).filter(line=>line.startsWith('| A'))
const markers=[
 'PREVIEW_PNG PREVIEW_FAILED_NONRETRYABLE PERSONAL_COMPLETE',
 'FAILED_UPLOAD_RETAINED_CAD CAD_FIRST_PDF_PASS',
 'IDENTICAL_PASS ACCESS',
 'TIMEOUT_PASS INTERRUPTED_PASS',
 'STOP_RERUN_PASS LATE_RESPONSE PEER_PROGRESS_PROTECTED',
 'EXPIRY_PASS PART_PARALLEL',
 'CANCEL_PASS TIMEOUT_PASS UI_ATOMIC_PASS',
 'SOURCE_STALE REPORT_IGNORED LAYOUT_PASS STALE_REVIEW_EXCLUDED',
 'RAW_NOTE_PASS CAD_DECISION CAD_SAVED',
 'MATERIAL_PRESERVED INHERIT_READBACK_PASS',
 'PREFILL REVIEW_VALUES INHERIT_READBACK_PASS',
 'ATOMIC_PASS PAIRS',
 'COMPATIBLE_SUBMITTED ATTACHMENT_FORMAL_PASS',
 'ROLLBACK_PASS STALE_REVIEW_EXCLUDED RELEASED_DETAIL',
 'DELETE_SUGGESTION_PASS COMPARE_PASS ATTACHMENT_FORMAL_PASS',
 'PART_PARALLEL HANDOFF_PREFILL_PASS',
 'FIVE_ROLLBACK_PASS BATCH_PAIR PAIR_EVIDENCE',
 'PAIRS REPLACEMENT_CHECK RETURN_REOPENED',
 'BOM_VISIBILITY BOM_REPLACEMENT OBSOLETE_REVIEW OBSOLETE_SEARCH PICK_ACTIVE PICK_CANCEL',
 'TRANSFER_REVIEW FORMAL_PRESERVED',
 'BUSY_PART_CHECK PART_PARALLEL',
 'HANDOFF_PREFILL_PASS FORMAL_PRESERVED',
 'NEW_FORMAL_PREFILL_PASS',
 'ATTACHMENT_SUMMARY REVIEW_REPORT_PASS',
 'SELECTION_PASS PART_PARALLEL',
 'REPORT_PENDING_REMOVAL REPORT_BEFORE_APPROVAL_PASS ATTACHMENT_FORMAL_PASS',
 'UI_DENIED UI_INPUT UI_ATOMIC_PASS',
 'RETURN_REOPENED BATCH_PAIR BATCH_SENT',
 'INDEPENDENT P07_INTENT',
 'SOURCE_NOTICE FORMAL_PRESERVED',
 'HISTORY_LABEL HISTORY_DENIAL CANCEL_PASS',
 'UI_ATOMIC_PASS RETURN_PRESERVED STALE_REVIEW_EXCLUDED',
 'REAPPLIED REAPPLY_CANCEL_PASS UI_ATOMIC_PASS'
]
assert.equal(rows.length,33)
assert.equal(markers.length,33)
const files=new Map()
for(const [index,line] of rows.entries()){
 const [,id,,references]=line.split('|').map(s=>s.trim())
 assert.equal(id,'A'+String(index+1).padStart(2,'0'))
 const logs=references.split('、').map(ref=>{
  assert.match(ref,/^[a-z0-9-]+$/)
  if(!files.has(ref)){
   const raw=readFileSync(join('output','playwright','dev137-stg-'+ref+'.json'),'utf8').replace(/^\uFEFF/,'')
   files.set(ref,JSON.stringify(JSON.parse(raw)))
  }
  return files.get(ref)
 }).join('\n')
 for(const m of markers[index].split(' '))assert.ok(logs.includes('DEV137_'+m),id+' '+m)
 if(id==='A14'){
  assert.ok(logs.includes('DEV137_REVIEW_RESULT A0101-M01 approve 409 200'))
  assert.ok(logs.includes('DEV137_REVIEW_RESULT A0101-M01 approve 200 404'))
 }
 if(id==='A19'){
  for(const expected of ['A0136-P02 Obsolete','A0136-P06 Released','A0101-P05 Released','A0101-P08 Released'])assert.ok(logs.includes('DEV137_OBSOLETE_SEARCH '+expected))
  assert.ok(logs.includes('DEV137_PICK_OBSOLETE_BUTTONS 1'))
  const fixed=files.get('40dea3683-picker')
  for(const expected of ['PICK_OBSOLETE_BUTTONS 0','PICK_ACTIVE A0101-P05','PICK_ACTIVE A0136-P06','PICK_CANCEL 200'])assert.ok(fixed?.includes('DEV137_'+expected),expected)
  assert.equal(fixed.match(/DEV137_BOM_EFFECTIVE/g)?.length,4)
  assert.ok(fixed.includes('05 LOGOUT true')&&!fixed.includes('SESSION_INCOMPLETE'))
 }
}
console.log('STG evidence index verified:',rows.length,'scenarios,',files.size,'source files')
