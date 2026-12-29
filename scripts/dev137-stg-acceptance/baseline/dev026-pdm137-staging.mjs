import { randomUUID } from 'node:crypto'
import { withStagingAccount, portalSessionHooks } from './dev026-account.mjs'

const portal='https://jenfu-platform-stg-1055054506544.asia-east1.run.app'
const org=portal.replace('jenfu-platform-','orgmaster-')
const pdm=portal.replace('jenfu-platform-','ai-pdm-')
const temporaryRoles=new Map([['TEST-01','role-rd'],['TEST-02','role-rd-manager'],
  ['TEST-03','role-procurement'],['TEST-04',null],['TEST-05','role-rd']])
const requestOptions={maxRedirects:0,timeout:15000}
const check=(ok,code)=>{ if(!ok) throw Error('DEV137_'+code) }
const text=value=>typeof value==='string' && value.trim().length>0
const sameGrant=(row,grant)=>row?.id===grant.id && row.employeeId===grant.employeeId &&
  row.roleId===grant.roleId && row.applicationId==='ai-pdm' && row.catalogVersion===grant.catalogVersion &&
  row.validFrom===grant.validFrom && row.validTo===grant.validTo &&
  row.scope?.kind==='workspace' && row.scope.value===grant.scope.value

async function checkPdmIdentity(context,plan) {
  const me=await context.request.get(pdm+'/api/auth/me',requestOptions)
  check(me.status()===200,'PDM_LOGIN_REQUIRED')
  const {session}=await me.json()
  check(session?.principalId===plan.principalId && session.employeeId===plan.employeeId,'PDM_IDENTITY')
}

async function checkResource(context,plan,expected) {
  const response=await context.request.get(pdm+'/api/pdm/drawing-revision-works/'+plan.resourceId,requestOptions)
  check(response.status()===expected,'PDM_RESOURCE_'+response.status())
  if(expected===200) check((await response.json()).data?.workId===plan.resourceId,'WRONG_WORK')
}

// operator is a separate OrgMaster STG Playwright APIRequestContext. Keep the
// normal command validation, revision fences and delegated authority on the server.
async function governance(operator,path,data) {
  const response=await operator.fetch(org+'/api/orgmaster/governance'+path,{
    method:data?'POST':'GET',headers:{Origin:org},maxRedirects:0,timeout:path==='/changes'?65000:15000,...(data?{data}:{})})
  check(response.ok(),'ORGMASTER_'+response.status())
  return response.json()
}

async function snapshot(operator,plan) {
  const result=await governance(operator,'/?view=assignments')
  const policy=result.document?.publishedVersions?.find(v=>v.id===result.document.activePolicyVersionId)?.policy
  const catalog=result.catalogs?.find(c=>c.applicationId==='ai-pdm')
  check(policy && Array.isArray(policy.roleAssignments) && text(result.revision),'NO_PUBLISHED_POLICY')
  check(catalog?.validationState==='valid' && ['dynamic-policy-v1','dynamic-policy-v2'].includes(catalog.publicationFormat)
    && catalog.catalogVersion===plan.catalogVersion &&
    (catalog.catalogSha256??catalog.payloadHash)===plan.catalogSha256,'CATALOG_CHANGED')
  const rows=policy.roleAssignments.filter(r=>r.applicationId==='ai-pdm' && r.employeeId===plan.employeeId)
  return {revision:result.revision,rows,active:rows.filter(r=>r.status==='active'),catalog}
}

// An acknowledgement can be lost after commit. Only repeat reads.
async function published(operator,plan,grant,status) {
  for (const delay of [0,1000,3000,7000,15000,30000]) {
    if(delay) await new Promise(resolve=>setTimeout(resolve,delay))
    let state
    try { state=await snapshot(operator,plan) }
    catch(error) {
      if (/^DEV137_ORGMASTER_50[0234]$/.test(error.message)||error.name==='TimeoutError') continue
      throw error
    }
    const row=state.rows.find(r=>r.id===grant.id)
    if(row) check(sameGrant(row,grant),'OWNERSHIP_UNCONFIRMED')
    if(row?.status===status) return state
    if(status==='active' && row?.status==='revoked') break
  }
  throw Error('DEV137_PUBLICATION_UNCONFIRMED')
}

function command(operator,plan,state,action) {
  return governance(operator,'/changes',{expectedRevision:state.revision,
    expectedOrganizationRevision:plan.organizationRevision,expectedCatalog:{
      catalogVersion:plan.catalogVersion,catalogSha256:plan.catalogSha256},
    command:{...action,commandId:randomUUID(),reason:'DEV-137 '+plan.account+' STG'}})
}

// The trusted owner passes a frozen, approved window and a live eligibility
// reader. No roster, account password, raw identity or session goes to stdout.
export async function withDev137StagingSeat({window,operator,chromium,login,resolveBinding,enterPdm,verifyRecovery},exercise) {
  const plan=Object.freeze(structuredClone(window))
  // Ordinary runs cannot acquire or revoke roles. Only an explicit temporary
  // assignment test needs an OrgMaster operator and a bounded grant window.
  const mode=plan.mode??'baseline'
  const seat=plan.account?.slice(-2)
  const temporary=mode==='temporary'
  const roleId=temporaryRoles.get(plan.account)
  check(temporaryRoles.has(plan.account) && plan.environment==='STG' && plan.applicationId==='ai-pdm' &&
    plan.scope==='current' && plan.syntheticOnly===true && text(plan.resourceId) && /^[a-zA-Z0-9_-]{1,128}$/.test(plan.resourceId) &&
    /^JFS99\d{2}$/.test(plan.employeeNumber) && text(plan.eligibilityVersion) &&
    [login,resolveBinding,verifyRecovery,exercise,...(temporary||seat!=='04'?[enterPdm]:[])].every(f=>typeof f==='function'),'WINDOW_INVALID')
  if(temporary) {
    check(plan.roleId===roleId && operator && /^[a-f0-9]{64}$/.test(plan.catalogSha256) &&
      [plan.organizationRevision,plan.catalogVersion,plan.recoveryOwner].every(text),'WINDOW_INVALID')
    check(plan.account!=='TEST-03' || plan.allowSharedDownload===true,'SHARING_NOT_APPROVED')
  } else {
    check(mode==='baseline' && (seat==='04' ? plan.roleId===null && plan.assignmentVersion==null :
      text(plan.roleId) && !/admin/i.test(plan.roleId) && text(plan.catalogVersion) &&
      Number.isSafeInteger(plan.assignmentVersion) && plan.assignmentVersion>0),'BASELINE_PLAN')
  }
  const expires=Date.parse(plan.validTo)
  const checkTime=()=>check(expires>Date.now() && expires-Date.now()<=30*60*1000,'WINDOW_EXPIRED')
  if(temporary) checkTime()
  const binding=async(principal,employee)=>{
    const actual=await resolveBinding(principal,employee)
    check(actual?.active===true && actual.admin===false && actual.environment==='STG' &&
      ['principalId','employeeId','identityIssuer','identitySubject','employeeNumber','eligibilityVersion','account']
        .every(k=>actual[k]===plan[k]),'BINDING_CHANGED')
    if(!temporary) {
      check(actual.roleId===plan.roleId && (seat==='04' ? actual.assignmentVersion==null :
        actual.scope==='current' && actual.catalogVersion===plan.catalogVersion &&
        actual.assignmentVersion===plan.assignmentVersion && actual.validTo===null),'BASELINE_CHANGED')
    }
    return actual
  }
  const hooks=portalSessionHooks({login,resolveBinding:binding})
  let recovered=true
  return withStagingAccount({portal,account:plan.account,expected:plan,chromium,sites:!temporary && seat==='04'?[]:['ai-pdm'],
    identify:hooks.identify,cleanup:async(context,sites)=>await hooks.cleanup(context,sites) && recovered},
  async context=>{
    check(operator!==context.request,'SEPARATE_OPERATOR_REQUIRED')
    if(!temporary) {
      if(seat!=='04') await enterPdm(context,pdm)
      const proof=await verifyDev137Baseline({seat,context,user:plan,resourceId:plan.resourceId,
        assignmentVersion:plan.assignmentVersion})
      const input={account:plan.account,origin:pdm,resourceId:plan.resourceId,proof:Object.freeze(proof)}
      recovered=false
      try {
        await exercise(context,{...input})
      } finally {
        await binding(plan.principalId,plan.employeeId)
        recovered=await verifyRecovery(context,{...input,withdrawn:false})===true
        check(recovered,'RECOVERY_UNCONFIRMED')
      }
      return {account:plan.account,environment:'STG',restored:true,proof}
    }
    const before=await snapshot(operator,plan)
    const existing=before.active[0]
    check(!before.active.length || (roleId && before.active.length===1 && plan.account!=='TEST-05' &&
      existing.roleId===roleId && existing.catalogVersion===plan.catalogVersion &&
      existing.scope?.kind==='workspace' && existing.scope.value===plan.scope &&
      Date.parse(existing.validFrom)<=Date.now() && (existing.validTo===null && plan.account!=='TEST-02' ||
        Date.parse(existing.validTo)>=expires && (plan.account!=='TEST-02'||Date.parse(existing.validTo)===expires))),
      'BASELINE_CONFLICT')
    let owned,firstFailure,admitted=false
    try {
      if (roleId && !existing) {
        const role=before.catalog.roles.find(r=>r.stableRoleId===roleId)
        check(role?.assignable && role.status==='active' && role.subjectKind==='employee' &&
          role.assignmentDisposition==='selectable' && role.riskLevel==='normal' &&
          role.allowedScopeKinds.includes('workspace'),'ROLE_UNAVAILABLE')
        const grant={id:'assignment-'+randomUUID(),employeeId:plan.employeeId,applicationId:'ai-pdm',
          roleId,roleCodeSnapshot:role.code,roleNameSnapshot:role.displayName,catalogVersion:plan.catalogVersion,
          scope:{kind:'workspace',value:plan.scope},status:'active',validFrom:new Date().toISOString(),
          validTo:new Date(expires).toISOString(),effectState:'not-synchronized'}
        const validation=await governance(operator,'/validate/assignment',grant)
        check(validation.status==='valid' && validation.catalogVersion===plan.catalogVersion &&
          validation.payloadHash===before.catalog.payloadHash,'ASSIGNMENT_INVALID')
        await binding(plan.principalId,plan.employeeId)
        checkTime()
        recovered=false
        owned=grant
        try { await command(operator,plan,before,{type:'UPSERT_ROLE_ASSIGNMENT',value:grant}) }
        catch { /* only an exact published readback can establish success */ }
        const after=await published(operator,plan,grant,'active')
        check(after.active.length===1 && sameGrant(after.active[0],grant),'ASSIGNMENT_UNCONFIRMED')
      }
      checkTime()
      recovered=false
      await enterPdm(context,pdm)
      await checkPdmIdentity(context,plan)
      admitted=true
      await checkResource(context,plan,roleId?200:403)
      checkTime()
      await exercise(context,{origin:pdm,account:plan.account,resourceId:plan.resourceId,expires})
      checkTime()
    } catch(error) {
      firstFailure=error
      throw error
    } finally {
      if(!recovered) {
        try {
          const current=await snapshot(operator,plan)
          if(owned) {
            const row=current.rows.find(r=>r.id===owned.id)
            check(sameGrant(row,owned),'OWNERSHIP_UNCONFIRMED')
            if(row.status==='active') {
              // Uncertain acknowledgement: read back the exact id. Never replay.
              try { await command(operator,plan,current,{type:'REVOKE_ROLE_ASSIGNMENT',id:owned.id}) }
              catch { /* mandatory postcondition below */ }
            }
          }
          const final=owned ? await published(operator,plan,owned,'revoked') : await snapshot(operator,plan)
          check(owned ? final.rows.some(r=>sameGrant(r,owned)&&r.status==='revoked') : true,'NOT_REVOKED')
          check(final.active.length===before.active.length && (!existing || sameGrant(final.active[0],existing)),
            'BASELINE_CHANGED')
          if(admitted && owned) {
            await checkResource(context,plan,401)
            const logout=await context.request.post(pdm+'/api/auth/logout',{...requestOptions,headers:{Origin:pdm},data:{}})
            check(logout.status()===200 && (await logout.json()).status==='completed','PDM_LOGOUT_FAILED')
            await enterPdm(context,pdm)
            await checkPdmIdentity(context,plan)
            await checkResource(context,plan,403)
          } else if(admitted) {
            await checkPdmIdentity(context,plan)
            await checkResource(context,plan,roleId?200:403)
          }
          check(await verifyRecovery(context,{origin:pdm,account:plan.account,resourceId:plan.resourceId,
            withdrawn:Boolean(owned)})===true,'RECOVERY_UNCONFIRMED')
          recovered=true
        } catch (error) {
          if(firstFailure) console.error('DEV137 primary check failed before recovery',plan.account)
          throw error
        }
      }
    }
    return {account:plan.account,environment:'STG',restored:true}
  })
}

// Read-only probe for an already roster-verified employee. The owner supplies
// the synthetic work and published version, never session credentials.
export async function verifyDev137Baseline({seat,context,user,resourceId,assignmentVersion}) {
  check(typeof seat==='string' && /^0[1-5]$/.test(seat) && text(resourceId) &&
    /^[a-zA-Z0-9_-]{1,128}$/.test(resourceId),'BASELINE_INPUT')
  const read=async url=>{
    const res=await context.request.get(url,requestOptions)
    check(res.status()===200,'READ_'+res.status())
    return res.json()
  }
  const actual=(await read(portal+'/api/auth/me')).user
  check(text(user?.principalId) && text(user.employeeId) && actual?.principalId===user.principalId &&
    actual.employeeId===user.employeeId && actual.administration?.dataState==='current' &&
    actual.administration.role===null,'PORTAL_IDENTITY')
  const {apps}=await read(portal+'/api/apps')
  check(Array.isArray(apps),'PORTAL_APPS')
  const matches=apps.filter(a=>a.applicationId==='ai-pdm')
  if(seat==='04') {
    check(matches.length===0,'UNEXPECTED_ADMISSION')
    const launch=await context.request.get(portal+'/api/apps/ai-pdm/launch',requestOptions)
    check(launch.status()===404,'EXPECTED_PORTAL_DENIAL')
    return {seat,portalLaunch:404,resourceChecked:false}
  }
  check(Number.isSafeInteger(assignmentVersion) && assignmentVersion>0 && matches.length===1 &&
    matches[0].assignmentVersion===assignmentVersion,'ASSIGNMENT_CHANGED')
  await checkPdmIdentity(context,user)
  const engineer=seat==='01'||seat==='05'
  const {pages,actions}=await read(pdm+'/api/numbering/permissions')
  check(pages?.['numbering.drawings.view']===true &&
    ['numbering.create','numbering.workspace.update','numbering.recognition.run'].every(k=>actions?.[k]===engineer) &&
    actions?.['approval.inbox.view']===(engineer||seat==='02'),'CAPABILITY_MISMATCH')
  const {data:work}=await read(pdm+'/api/pdm/drawing-revision-works/'+resourceId)
  check(work?.workId===resourceId && work.entityType==='drawing' && work.identity?.name==='DEV137驗證治具','WRONG_WORK')
  check(work.readonly===!engineer && work.interaction?.canMutateContent===engineer,'WORK_ACCESS')
  if(engineer) {
    const {data:lease}=await read(pdm+'/api/pdm/edit-sessions/drawing/'+resourceId)
    check(lease?.editable===true,'WORK_NOT_EDITABLE')
  }
  return {seat,assignmentVersion,resourceChecked:true,canEdit:engineer,reviewInbox:actions['approval.inbox.view']}
}
