import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { installDev127ConsumerFixture } from './dev127-consumer-postgres-fixture.mjs';
import { contractDigest, LOCAL_FIXTURE_VERSION } from '../../contracts/local-principal-sandbox/v1/protocol.mjs';
import { DrawingRecognitionAsyncRepository } from '../../src/lib/repositories/drawing-recognition-async-repository.ts';
import { splitPartWorkPayload } from '../../src/lib/part-work-attachment-changes.ts';
import { isDrawingRecognitionV1Enabled } from '../../src/lib/number-state-flow-feature.ts';

// Real loopback Next routes and signed, target-bound local Principal admission.
// Only the disposable PostgreSQL runner can supply this fresh marked database.
export async function checkDev132ApiAcceptance({browserReviewId,admin,database,connectionString,taskRoot,sandboxId,root,freePort,released,pilot=false}) {
  const sql=name=>fs.readFileSync(path.join(root,'db/postgres',name),'utf8');
  const {rows:[targetGuard]}=await admin.query(`SELECT current_database() AS name,
    shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()),'pg_database') AS marker`);
  assert.equal(targetGuard.name,'jenfu_local_'+sandboxId.replaceAll('-','_'));
  assert.equal(targetGuard.marker,'ai-pdm.dev132-api-fixture.v1:'+sandboxId);
  // The real application shell reads the service notice even in a disposable cluster.
  await admin.query(sql('121_dev025_service_notice.sql'));
  for(const roleName of ['jenfu_orgmaster_runtime','jenfu_orgmaster_migrator','jenfu_platform_runtime','jenfu_r1_verifier']) {
    if(!(await admin.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[roleName])).rowCount)
      await admin.query(`CREATE ROLE ${roleName} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
  }
  const fixture=await installDev127ConsumerFixture(admin,{pdmRoot:root,installConsumer:false,reuseNativeSecuritySchema:true});
  const consumer=sql('096_dev127_platform_super_admin_consumer.sql');
  await admin.query('SET ROLE jenfu_ai_pdm_migrator');
  await admin.query(consumer.slice(consumer.indexOf('CREATE FUNCTION ai_pdm_core.dev127_policy_definition_v2'),consumer.indexOf('-- Obtain every potentially contended apply row')));
  const viewStart=consumer.indexOf('CREATE VIEW ai_pdm_contract.v_application_role_catalog_v3');
  await admin.query(consumer.slice(viewStart,consumer.indexOf('-- Source-protected installation command:',viewStart)));
  const upgradeStart=consumer.indexOf('CREATE FUNCTION ai_pdm_core.role_policy_upgrade_v2(');
  await admin.query(consumer.slice(upgradeStart,consumer.indexOf('$upgrade$;',upgradeStart)+'$upgrade$;'.length));
  // Install the same published-catalog read boundary as migration 096.
  for(const verb of ['REVOKE ALL ON','GRANT SELECT ON']) {
    const start=consumer.indexOf(verb+' ai_pdm_contract.v_application_role_catalog_v3 ');
    assert.ok(start>=0,'published catalog ACL required');
    await admin.query(consumer.slice(start,consumer.indexOf(';',start)+1));
  }
  await admin.query('RESET ROLE');
  await fixture.upgrade();
  await admin.query(sql('091_dev126_local_principal_sandbox.sql'));
  const accounts=pilot ? await import('./dev137-accounts.mjs') : null;
  if (pilot) await accounts.installSchema(admin,sql,sandboxId);
  await admin.query(sql('113_dev121_principal_login_state.sql'));
  // The native registry now records exact issuer/subject/account type at login.
  await admin.query(sql('115_dev121_job_original_login.sql'));
  assert.equal((await admin.query(`SELECT column_name FROM information_schema.columns
    WHERE table_schema='ai_pdm_core' AND table_name='principal_session_records'
      AND column_name IN ('identity_issuer','identity_subject','account_type')`)).rowCount,3);
  await admin.query(sql('120_dev129_assembly_job_login.sql'));
  const appPort=await freePort(), platformPort=await freePort();
  const origin=`http://127.0.0.1:${appPort}`, generation=randomUUID();
  const sandboxRoot=path.join(taskRoot,'http-sandbox');
  for(const directory of ['control','data','repository'])fs.mkdirSync(path.join(sandboxRoot,directory),{recursive:true});
  const dataDirectory=path.join(sandboxRoot,'data'),repositoryDirectory=path.join(sandboxRoot,'repository');
  const runtimeUrl=new URL(connectionString);
  runtimeUrl.username='jenfu_ai_pdm_runtime';runtimeUrl.password=randomBytes(32).toString('base64url');
  const runtimeRole=runtimeUrl.username;
  // Generated password belongs only to this disposable local role. Never log it.
  await admin.query(`ALTER ROLE jenfu_ai_pdm_runtime LOGIN PASSWORD '${runtimeUrl.password}'`);
  const role=fixture.upgraded.roles.find(value=>value.stableRoleId==='role-rd');
  assert.ok(role);
  const binding={catalogVersion:fixture.upgraded.candidateCatalogVersion,catalogSha256:fixture.upgraded.contentHash,
    stableRoleId:role.stableRoleId,roleDefinitionHash:role.roleDefinitionHash,companyId:'company-jenfu',scopeKind:'global',scopeRef:null};
  const payload={contractVersion:LOCAL_FIXTURE_VERSION,fixtureVersion:'dev132-api-v1',scenarios:[{
    scenarioId:'dev132-editor',label:'DEV132 isolated editor',principalId:'local-dev132-editor',employeeId:'employee-local-dev132-editor',
    identityIssuer:'urn:jenfu:local-principal-sandbox',identitySubject:'local-dev132-editor',accountType:'human_personal',
    principalStatus:'active',employeeStatus:'active',accountLifecycleVersion:1,profileVersion:1,grants:[]} ]};
  const fixtureHash=contractDigest(payload), fixtureVersion=payload.fixtureVersion;
  const fixturePath=path.join(sandboxRoot,'control','fixtures.json');
  fs.writeFileSync(fixturePath,JSON.stringify({...payload,fixtureHash}),{mode:0o600});
  const target={applicationId:'ai-pdm',sandboxId,databaseName:runtimeUrl.pathname.slice(1),sandboxRoot,dataDirectory,repositoryDirectory,
    generation,fixtureVersion,fixtureHash,nativeSessionContractVersion:'jenfu.ai-pdm-session.v2'};
  const targetFingerprint=contractDigest(target);
  const profile={profileVersion:'ai-pdm.local-runtime.v1',applicationId:'ai-pdm',sandboxId,origin,platformOrigin:`http://127.0.0.1:${platformPort}`,
    bindHost:'127.0.0.1',databaseUrl:runtimeUrl.href,runtimeRole,sandboxRoot,dataDirectory,repositoryDirectory,
    fixture:{version:fixtureVersion,hash:fixtureHash,path:fixturePath},nativeSessionContractVersion:target.nativeSessionContractVersion,
    platformClient:{clientId:'ai-pdm',key:randomBytes(32).toString('base64url')},
    principalSessionKey:{keyId:'dev132-local',secret:randomBytes(32).toString('base64url')},catalogBindings:[binding]};
  fs.writeFileSync(path.join(sandboxRoot,'control','ai-pdm-runtime.json'),JSON.stringify(profile),{mode:0o600});
  await admin.query(`INSERT INTO ai_pdm_core.local_sandbox_target_metadata
    (application_id,sandbox_id,database_name,status,generation,fixture_version,fixture_hash,native_session_contract_version,
      sandbox_root,data_directory,repository_directory,target_fingerprint)
    VALUES('ai-pdm',$1,current_database(),'ready',$2,$3,$4,$5,$6,$7,$8,$9)`,
    [sandboxId,generation,fixtureVersion,fixtureHash,target.nativeSessionContractVersion,sandboxRoot,dataDirectory,repositoryDirectory,targetFingerprint]);
  await admin.query(`COMMENT ON DATABASE "${target.databaseName}" IS 'jenfu.local-principal-bootstrap.v1:${sandboxId}:${generation}'`);
  await admin.query(`INSERT INTO ai_pdm_core.companies(id,company_code,display_name) VALUES ('company-jenfu','JENFU','DEV132 isolated company') ON CONFLICT DO NOTHING`);
  if (pilot) {
    // Direct Next startup bypasses predev:server. Use the same pinned PDF worker and OCR assets.
    const assets=spawnSync(process.execPath,['scripts/prepare-dev-082-ocr-assets.mjs'],{
      cwd:root,windowsHide:true,timeout:60000,stdio:['ignore','ignore','inherit'],
    });
    assert.equal(assets.status,0,'DEV137 OCR asset preparation failed');
    await accounts.prepare(admin,sql);
  } else {
    const install=spawnSync(process.execPath,['scripts/install-local-test-admin.mjs','--install'],{cwd:root,windowsHide:true,encoding:'utf8',timeout:30000,
      env:{...process.env,NODE_ENV:'development',JENFU_LOCAL_SANDBOX_ROOT:sandboxRoot,PDM_LOCAL_TEST_ADMIN_INSTALL_URL:connectionString}});
    const installCode=(install.stderr??'').match(/\b(?:LOCAL_TEST_ADMIN|JENFU_LOCAL_SANDBOX)_[A-Z0-9_]+\b/u)?.[0]??'INSTALLER_PROCESS_FAILURE';
    assert.equal(install.status,0,'fixed local test administrator installation failed: '+installCode);
  }
  await admin.query(`GRANT USAGE ON SCHEMA ai_pdm_core,ai_pdm_contract TO jenfu_ai_pdm_runtime;
    ${pilot ? accounts.businessGrants : 'GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA ai_pdm_core TO jenfu_ai_pdm_runtime;'}
    GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA ai_pdm_core TO jenfu_ai_pdm_runtime;`);
  // Reproduce the initial business grants, then restore the exact later
  // security/catalog/local-target ACLs. Test runtime cannot edit its authority.
  function acl(name,start,end) {
    const source=sql(name).replaceAll('\r\n','\n'),from=source.indexOf(start),to=source.indexOf(end,from);
    assert.ok(from>=0&&to>from,'exact owner ACL source required');return source.slice(from,to);
  }
  await admin.query(acl('065_dev121_principal_security_subject.sql','REVOKE ALL ON\n  ai_pdm_core.principal_accounts,','-- The owner command must not rely'));
  await admin.query(acl('086_dev123_role_policy_editor_v1.sql','REVOKE ALL ON TABLE ai_pdm_core.role_policy_drafts,','CREATE FUNCTION ai_pdm_core.dev123_guard_draft_v1'));
  await admin.query(acl('091_dev126_local_principal_sandbox.sql','REVOKE ALL ON TABLE ai_pdm_core.local_sandbox_target_metadata,','COMMIT;'));
  const {rows:[aclReadback]}=await admin.query(`SELECT
    NOT has_table_privilege('jenfu_ai_pdm_runtime','ai_pdm_core.local_sandbox_target_metadata','UPDATE')
    AND NOT has_table_privilege('jenfu_ai_pdm_runtime','ai_pdm_core.principal_accounts','UPDATE')
    AND NOT has_table_privilege('jenfu_ai_pdm_runtime','ai_pdm_core.active_role_catalog','UPDATE') AS safe`);
  assert.equal(aclReadback.safe,true,'runtime authority and sandbox metadata must remain protected');
  const distDir='.tmp/dev132-api-'+sandboxId,logPath=path.join(root,'.tmp',sandboxId+'-next.log');
  fs.mkdirSync(path.dirname(logPath),{recursive:true});
  const output=fs.openSync(logPath,'w');
  const environment={...process.env,NODE_ENV:'development',PDM_NEXT_DIST_DIR:distDir,
    PDM_DATA_DIR:dataDirectory,PDM_REPOSITORY_DIR:repositoryDirectory,PDM_DB_PROVIDER:'postgres',PDM_POSTGRES_URL:runtimeUrl.href,
    PDM_POSTGRES_POOLER_MODE:'off',PDM_AUTH_MODE:'firebase_bff',PDM_JENFU_PLATFORM_AUTH_MODE:'on',PDM_JENFU_ENTITLEMENT_MODE:'enforce',
    PDM_LOCAL_PRINCIPAL_SANDBOX:'1',PDM_LOCAL_TEST_ADMIN:'1',JENFU_LOCAL_SANDBOX_ENABLED:'1',JENFU_LOCAL_SANDBOX_ID:sandboxId,
    JENFU_LOCAL_SANDBOX_ROOT:sandboxRoot,JENFU_LOCAL_SANDBOX_ORIGIN:origin,JENFU_LOCAL_SANDBOX_PLATFORM_ORIGIN:profile.platformOrigin,
    JENFU_LOCAL_SANDBOX_BIND_HOST:'127.0.0.1',JENFU_LOCAL_SANDBOX_DATABASE_URL:runtimeUrl.href,JENFU_LOCAL_SANDBOX_RUNTIME_ROLE:runtimeRole,
    PDM_NUMBER_LIFECYCLE_V2:'true',PDM_UNIFIED_DRAWING_WORKBENCH_V1:'true',
    PDM_DRAWING_RECOGNITION_V1:'true',NEXT_TELEMETRY_DISABLED:'1'};
  assert.equal(isDrawingRecognitionV1Enabled(environment),true,'recognition fixture must explicitly enable its feature dependencies');
  for(const key of ['K_SERVICE','K_REVISION','FUNCTION_TARGET','FUNCTION_NAME','FIREBASE_CONFIG','JENFU_LOCAL_SANDBOX_MODE',
    'JENFU_FIREBASE_PROJECT_ID','JENFU_IDENTITY_ISSUER','JENFU_IDENTITY_AUDIENCE','PDM_FIREBASE_PROJECT_ID','PDM_FIREBASE_API_KEY',
    'PDM_FIREBASE_AUTH_DOMAIN','PDM_FIREBASE_APP_ID','PDM_JENFU_SSO_BROKER_ORIGIN','PDM_JENFU_SSO_HANDOFF_MODE']) environment[key]='';
  delete environment.JENFU_LOCAL_SANDBOX_MODE;
  if (pilot) accounts.configure(environment,origin);
  const child=spawn(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'dev','--webpack','--hostname','127.0.0.1','--port',String(appPort)],
    {cwd:root,windowsHide:true,env:environment,stdio:['ignore',output,output]});
  fs.closeSync(output);
  process.stdout.write(JSON.stringify({runtimeDeclaration:{purpose:'DEV132 signed local Principal and Next API acceptance',port:appPort,
    ownerPid:child.pid,logPath,cleanup:'stop exact child tree, verify port release, remove own Next output; caller removes disposable cluster/profile'}})+'\n');
  let cookie='',browser;
  async function request(endpoint,body,expected=200,extra={}) {
    const response=await fetch(origin+endpoint,{method:body===undefined?'GET':'POST',headers:{origin,'content-type':'application/json',
      ...(cookie?{cookie}:{}),...extra},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(120000)});
    const result=await response.json().catch(()=>({}));
    assert.equal(response.status,expected,`${endpoint}: ${result.code??result.error?.code??'unexpected response'}`);
    return {response,result};
  }
  try {
    const deadline=Date.now()+90000;
    while(await released(appPort)) {
      if(child.exitCode!==null || Date.now()>deadline)throw new Error('DEV132_NEXT_START_FAILED');
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    await request('/api/numbering/records',{coreName:'DENIED',itemKind:'manufactured',drawingOnly:true,drawingRequested:true,drawingPurposeCode:'M'},401);
    if (pilot) {
      browser=await chromium.launch({headless:true,channel:'msedge'});
      return await accounts.run({admin,database,origin,browser,sandboxId});
    }
    const login=await request('/api/auth/local-test-admin',{});
    cookie=login.response.headers.get('set-cookie')?.split(';')[0]??'';
    assert.ok(cookie,'real signed local Principal cookie required');
    const identity=await request('/api/auth/me');
    assert.equal(identity.result.session.principalId,'pdm-local-test-admin');
    const created=await request('/api/numbering/records',{coreName:'DEV132 real API Drawing only',itemKind:'manufactured',drawingOnly:true,
      drawingRequested:true,drawingPurposeCode:'M'},201,{'idempotency-key':'dev132-api-drawing-only'});
    const createdHash=createHash('sha256').update(JSON.stringify(created.result)).digest('hex');
    const counts=await database.queryOne(`SELECT count(*)::int AS parts FROM part_numbers WHERE company_id='company-jenfu'`);
    assert.equal(counts.parts,0,'actual HTTP Drawing-only creates no Part');
    const replay=await request('/api/numbering/records',{coreName:'DEV132 real API Drawing only',itemKind:'manufactured',drawingOnly:true,
      drawingRequested:true,drawingPurposeCode:'M'},201,{'idempotency-key':'dev132-api-drawing-only'});
    assert.equal(replay.result.drawingWork.workId,created.result.drawingWork.workId,'same API receipt keeps the same work');
    const work=created.result.drawingWork;
    assert.ok(work?.workId&&work.drawingId);
    const workRead=await request('/api/pdm/drawing-revision-works/'+encodeURIComponent(work.workId));
    assert.equal(workRead.result.data.readonly,false);
    assert.equal(workRead.result.data.identity.name,'DEV132 real API Drawing only');
    // Compile/admit this real endpoint before the UI's bounded 10-second
    // permission fetch. Next dev compilation is not production request latency.
    const permissions=await request('/api/numbering/permissions');
    assert.equal(permissions.result.actions['numbering.create'],true);
    assert.equal(permissions.result.actions['numbering.link_variant'],true);
    // Compile the lease route before the client's 10s deadline. GET takes no lock.
    const leasePath='/api/pdm/edit-sessions/drawing/'+encodeURIComponent(work.workId);
    // Compile the parallel workspace reads before opening the timed browser session.
    await request('/api/pdm/drawing-revision-works/'+encodeURIComponent(work.workId)+'/assembly-packages');
    await request('/api/numbering/drawings/A0001-M01/recognition-session');
    await request('/api/approvals/inbox?view=count&status=pending&limit=1');
    const initialLease=await request(leasePath);
    assert.equal(initialLease.result.data.editable,true);
    browser=await chromium.launch({headless:true,executablePath:path.join(process.env['ProgramFiles(x86)']??'C:/Program Files (x86)','Microsoft/Edge/Application/msedge.exe')});
    if(process.env.DEV133_API_ACCEPTANCE==='1') {
      const {checkDev133NumberingBrowser}=await import('./dev133-numbering-browser.mjs');
      await checkDev133NumberingBrowser({browserReviewId,browser,cookie,origin,database,root,request});
      process.stdout.write(JSON.stringify({apiAcceptance:{status:'PASS',scope:'DEV133 numbering; DEV132 recognition and workspace suite not selected',identity:'signed local test Principal'}})+'\n');
      return;
    }
    const screenshots=path.join(root,'output/playwright/dev132-api');fs.mkdirSync(screenshots,{recursive:true});
    for(const width of [1440,390]) {
      const context=await browser.newContext({viewport:{width,height:900}});
      const separator=cookie.indexOf('=');
      await context.addCookies([{name:cookie.slice(0,separator),value:cookie.slice(separator+1),url:origin,httpOnly:true,sameSite:'Strict'}]);
      const page=await context.newPage();page.setDefaultTimeout(90000);
      try {
        await page.goto(`${origin}/numbering/drawings/${encodeURIComponent(work.drawingId)}/workspace?workId=${encodeURIComponent(work.workId)}`,{waitUntil:'domcontentloaded',timeout:120000});
        await page.getByRole('button',{name:'編輯',exact:true}).first().click();
        await page.getByRole('tab',{name:/圖料關聯/}).click();
        const allocate=page.getByRole('button',{name:'新增新料號',exact:true});
        await allocate.waitFor();
        if(width===1440) {
          await allocate.click();
          await page.getByRole('button',{name:'建立料號並連結此圖',exact:true}).click();
          await page.getByRole('tab',{name:'圖料關聯',exact:true}).waitFor();
          await allocate.waitFor();
          const linked=await database.queryOne(`SELECT count(*)::int AS count FROM drawing_part_links link JOIN drawing_numbers drawing
            ON drawing.id=link.drawing_number_id JOIN part_numbers part ON part.id=link.part_number_id
            WHERE drawing.company_id='company-jenfu' AND part.company_id=drawing.company_id AND link.link_type='primary_manufacturing'`);
          assert.equal(linked.count,1,'actual UI allocation creates one manufacturing link');
        }
        const dimensions=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));
        assert.ok(dimensions.scroll<=dimensions.width+1,'actual workspace must fit the viewport');
        await page.screenshot({path:path.join(screenshots,`drawing-part-${width}.png`)});
        // Hand the work back through the UI before closing this viewport.
        const releasedLease=page.waitForResponse(response=>new URL(response.url()).pathname===leasePath &&
          response.request().method()==='DELETE');
        await page.getByRole('button',{name:'返回圖號清單',exact:true}).click();
        assert.equal((await releasedLease).status(),200,'editor releases the lease before the next viewport');
      } finally {await context.close();}
    }
    // Extraction output is a fixture; admission, route, planning, command,
    // transaction, Principal provenance and persisted readback are real here.
    const part=await database.queryOne("SELECT id FROM part_numbers WHERE company_id='company-jenfu'");
    const revisionId=workRead.result.data.revisionId,sourceHash='c'.repeat(64),sessionId='dev132-api-recognition';
    await database.execute(`INSERT INTO file_assets(id,file_name,file_ext,mime_type,file_size,content_hash,linked_entity_type,linked_entity_id)
      VALUES ('dev132-api-source','A0001-M01.SLDDRW','SLDDRW','application/octet-stream',0,:hash,'drawing_revision',:revisionId)`,{hash:sourceHash,revisionId});
    await database.execute(`INSERT INTO drawing_revision_files(id,company_id,drawing_revision_id,source_file_asset_id,role,role_source,is_primary)
      VALUES ('dev132-api-binding','company-jenfu',:revisionId,'dev132-api-source','drawing_2d','system',1)`,{revisionId});
    await database.execute(`INSERT INTO drawing_revision_work_files(work_id,file_binding_id,ordinal,content_hash)
      VALUES (:workId,'dev132-api-binding',0,:hash)`,{workId:work.workId,hash:sourceHash});
    const basis=await new DrawingRecognitionAsyncRepository(database).readCurrentSourceBasis({companyId:'company-jenfu',sourceContextType:'drawing_revision',sourceContextId:revisionId});
    await database.execute(`INSERT INTO drawing_recognition_sessions(id,company_id,source_context_type,source_context_id,source_lineage_key,
      drawing_id,drawing_revision_id,source_set_fingerprint,deduplication_key,status,created_by,initiator_principal_id)
      VALUES (:id,'company-jenfu','drawing_revision',:revisionId,:lineage,:drawingId,:revisionId,:fingerprint,:id,'review_ready','pdm-local-test-admin-user','pdm-local-test-admin')`,
      {id:sessionId,revisionId,lineage:'drawing_revision:'+revisionId,drawingId:work.drawingId,fingerprint:basis.sourceSetFingerprint});
    await database.execute(`INSERT INTO drawing_recognition_sources(id,session_id,company_id,file_asset_id,content_hash,file_name,file_ext,mime_type,file_size,source_role)
      VALUES ('dev132-api-evidence',:id,'company-jenfu','dev132-api-source',:hash,'A0001-M01.SLDDRW','SLDDRW','application/octet-stream',0,'drawing_2d')`,{id:sessionId,hash:sourceHash});
    await database.execute(`INSERT INTO drawing_recognition_candidates(id,session_id,company_id,category,field_key,field_label,proposed_value,normalized_value,
      proposed_owner_type,applicability_scope,variant_status,confidence_band,review_state,group_key)
      VALUES ('dev132-api-material',:id,'company-jenfu','part_attribute','material','材質','SUS304','SUS304','part_number','per_part','changed','high','proposed','material')`,{id:sessionId});
    const recognition=await request('/api/numbering/recognition-sessions/'+sessionId);
    const projection=recognition.result.session;
    const handoffBody={expectedRowVersion:projection.rowVersion,expectedSourceSetFingerprint:projection.sourceSetFingerprint,
      expectedRelationScopeFingerprint:projection.applicationScope.relationScopeFingerprint,expectedWorkScopeFingerprint:projection.applicationScope.workScopeFingerprint,
      commonValues:[],overrides:[{partId:part.id,fieldKey:'material',intent:'value',value:'SUS304',conflictResolution:'use_recognition'}],
      ownerAssignments:[{candidateId:'dev132-api-material',partId:part.id}]};
    const editToken=randomUUID();
    const editLease=await request(leasePath,{},200,{'x-pdm-edit-token':editToken});
    assert.equal(editLease.result.data.owned,true);
    const handoffHeaders={'x-pdm-edit-token':editToken,'x-pdm-edit-generation':String(editLease.result.data.generation),'idempotency-key':'dev132-real-api-handoff','x-pdm-workbench-contract':recognition.result.meta.contractToken};
    const preview=await request(`/api/numbering/recognition-sessions/${sessionId}/handoff`,{...handoffBody,previewOnly:true},200,handoffHeaders);
    assert.equal(preview.result.preview.ownerConflicts.length,0);
    assert.equal((await database.queryOne('SELECT count(*)::int AS count FROM drawing_recognition_formalization_events WHERE session_id=:id',{id:sessionId})).count,0);
    const handoff=await request(`/api/numbering/recognition-sessions/${sessionId}/handoff`,handoffBody,200,handoffHeaders);
    const duplicate=await request(`/api/numbering/recognition-sessions/${sessionId}/handoff`,handoffBody,200,handoffHeaders);
    assert.equal(duplicate.result.handoff.eventId,handoff.result.handoff.eventId);
    const changed=await database.queryOne('SELECT proposed_payload FROM part_change_works WHERE part_id=:id AND company_id=\'company-jenfu\'',{id:part.id});
    assert.equal(splitPartWorkPayload(changed.proposed_payload).fields.materialLabel,'SUS304');
    assert.equal((await database.queryOne("SELECT proposed_owner_id FROM drawing_recognition_candidates WHERE id='dev132-api-material'")).proposed_owner_id,null);
    const event=await database.queryOne('SELECT actor_principal_id FROM drawing_recognition_formalization_events WHERE id=:id',{id:handoff.result.handoff.eventId});
    assert.equal(event.actor_principal_id,'pdm-local-test-admin');
    process.stdout.write(JSON.stringify({apiAcceptance:{status:'PASS',identity:'signed local test Principal',checks:['unauthenticated create denied',
      'target-bound local login','authenticated identity readback','Drawing-only HTTP create with zero Parts','same-request HTTP replay',
      'actual signed work read','actual Edge workspace and early Part allocation','desktop and narrow real API workspace',
      'real HTTP handoff preview without writes','real signed handoff and persisted Part work','event Principal provenance and idempotent replay'],createdResponseHash:createdHash}})+'\n');
  } catch (error) {
    // Preserve the first diagnostic even when process cleanup also fails.
    process.stderr.write('DEV132 first API/browser failure: '+String(error.stack ?? error)+'\n');
    throw error;
  } finally {
    await browser?.close();
    if(child.exitCode===null) {
      if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});
      else child.kill('SIGTERM');
      await Promise.race([once(child,'exit').catch(()=>{}),new Promise(resolve=>setTimeout(resolve,5000))]);
    }
    assert.equal(await released(appPort),true,'task-owned Next port must be released');
    const absolute=path.resolve(root,distDir),allowed=path.resolve(root,'.tmp')+path.sep;
    assert.ok(absolute.startsWith(allowed));
    fs.rmSync(absolute,{recursive:true,force:true});
    const configName=createHash('sha256').update(distDir).digest('hex').slice(0,16)+'.json';
    fs.rmSync(path.join(root,'.tmp','next-tsconfig',configName),{force:true});
  }
}
