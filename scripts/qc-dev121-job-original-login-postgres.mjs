import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {spawnSync,spawn} from 'node:child_process';
const root=process.cwd(),tempBase=path.resolve(os.tmpdir());
const task=fs.mkdtempSync(path.join(tempBase,'aipdm-dev121-job-login-'));
const cluster=path.join(task,'cluster'),bin=process.env.PDM_POSTGRES_BIN??process.env.PGBIN??(process.platform==='win32'?'C:\\Program Files\\PostgreSQL\\18\\bin':'');
let started=false,port;
function run(name,args){const result=spawnSync(path.join(bin,process.platform==='win32'?name:name.replace(/\.exe$/u,'')),args,{windowsHide:true,encoding:'utf8',stdio:name==='pg_ctl.exe'?'ignore':'pipe'});if(result.status!==0)throw new Error(`${name}: ${result.stderr??result.error?.code??result.status}`);return result.stdout?.trim();}
try {
  console.log(JSON.stringify({postgresVersion:run('postgres.exe',['--version']),platform:process.platform}));
  const preflight=await new Promise(resolve=>{const server=net.createServer(socket=>socket.end());server.once('error',error=>resolve({allowed:false,reason:error.code}));
    server.listen(0,'127.0.0.1',()=>{const socket=net.createConnection({host:'127.0.0.1',port:server.address().port});socket.setTimeout(3000);
      const finish=(allowed,reason)=>{socket.destroy();server.close(()=>resolve({allowed,reason}));};
      socket.once('connect',()=>finish(true,null));socket.once('error',error=>finish(false,error.code));socket.once('timeout',()=>finish(false,'LOCALHOST_TIMEOUT'));});});
  if(!preflight.allowed){console.log(JSON.stringify({status:'NOT_RUN',preflight:'localhost',reason:preflight.reason}));throw new Error('DEV121_LOCALHOST_PREFLIGHT_NOT_RUN');}
  port=await new Promise((resolve,reject)=>{const server=net.createServer();server.once('error',reject);server.listen(0,'127.0.0.1',()=>{const selected=server.address().port;server.close(error=>error?reject(error):resolve(selected));});});
  console.log(JSON.stringify({runtimeDeclaration:{project:root,purpose:'DEV-121 original-login job isolation, runtime ACL and logout concurrency',port,ownerPid:process.pid,taskRoot:task,cleanupCondition:'stop exact cluster, release port and remove task-owned temp',productionWrites:false}}));
  run('initdb.exe',['-D',cluster,'--auth-local=trust','--auth-host=trust','--username=postgres','--encoding=UTF8','--no-locale']);
  run('pg_ctl.exe',['-D',cluster,'-l',path.join(task,'postgres.log'),'-o',`-p ${port} -h 127.0.0.1`,'-w','start']);started=true;
  await new Promise((resolve,reject)=>{const child=spawn(process.execPath,[path.join(root,'node_modules/vitest/vitest.mjs'),'run','--config','vitest.config.ts','src/lib/principal-job-authority.postgres.test.ts','--no-cache','--maxWorkers=1'],
    {cwd:root,stdio:'inherit',windowsHide:true,env:{...process.env,DEV121_JOBS_TEST_PG:`postgresql://postgres@127.0.0.1:${port}/postgres`,PDM_DATA_DIR:path.join(task,'data'),PDM_REPOSITORY_DIR:path.join(task,'repository')}});
    const timer=setTimeout(()=>{child.kill();reject(new Error('DEV121_JOB_LOGIN_POSTGRES_TIMEOUT'));},90000);
    child.once('error',error=>{clearTimeout(timer);reject(error);});child.once('exit',code=>{clearTimeout(timer);code===0?resolve():reject(new Error(`DEV121_JOB_LOGIN_POSTGRES_FAILED:${code}`));});});
} finally {
  if(started)run('pg_ctl.exe',['-D',cluster,'-m','fast','-w','stop']);
  if(port){const released=await new Promise(resolve=>{const socket=net.createConnection({host:'127.0.0.1',port});socket.once('connect',()=>{socket.destroy();resolve(false);});socket.once('error',()=>resolve(true));});if(!released)throw new Error('DEV121_JOB_LOGIN_PORT_NOT_RELEASED');}
  if(!path.resolve(task).startsWith(tempBase+path.sep)||!path.basename(task).startsWith('aipdm-dev121-job-login-'))throw new Error('DEV121_JOB_LOGIN_CLEANUP_SCOPE_INVALID');
  fs.rmSync(task,{recursive:true,force:true});console.log(JSON.stringify({cleanup:'task-owned PostgreSQL stopped; port released; temporary data removed',port}));
}
