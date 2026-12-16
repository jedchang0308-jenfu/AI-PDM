import assert from "node:assert/strict";
import {createServer} from "node:http";
import {Readable} from "node:stream";
import {pipeline} from "node:stream/promises";
import fs from "node:fs/promises";
import path from "node:path";
import {chromium} from "playwright";
import {build} from "vite";

/** Render actual owner components. Browser permission projection and Next
 * navigation use fixture adapters; selected requests dispatch real owner routes. */
export async function verifyAssemblySubmitBrowser({dispatch,workId,drawingId,exercise,outputDirectory,createContext=null}) {
  assert.match(workId,/^[a-zA-Z0-9-]+$/u);
  const root=process.cwd(),temporaryBase=path.join(root,".tmp");await fs.mkdir(temporaryBase,{recursive:true});
  const temporary=await fs.mkdtemp(path.join(temporaryBase,"dev129-submit-browser-"));
  let browser,server;const calls=[],errors=[];
  try {
    const navigation=path.join(temporary,"navigation.ts");
    await fs.writeFile(navigation,`const router={push:(url:string)=>{${createContext?'location.href=url;':'(window as any).__navigation=url;'}},replace:(url:string)=>{history.replaceState({},"",url);},refresh:()=>{location.reload();}};export const useRouter=()=>router;export const usePathname=()=>location.pathname;export const useSearchParams=()=>new URLSearchParams(location.search);`);
    const permissions=path.join(temporary,"permissions.ts");
    await fs.writeFile(permissions,'export const usePdmPermissions=()=>({state:{kind:"ready"},allowsAction:(code:string)=>!(new URLSearchParams(location.search).get("fixtureReadOnly")==="1"&&code==="numbering.workspace.update"),retry:()=>{}});');
    const entry=path.join(temporary,"entry.tsx");
    await fs.writeFile(entry,createContext?`
      import React from "react";
      import {createRoot} from "react-dom/client";
      import {IndependentBomWorkspace} from "@/components/independent-bom-workspace";
      import {AssemblyBomDraft} from "@/components/drawing-assembly-bom-draft";
      import {CanonicalNumberingCreateForm} from "@/components/canonical-numbering-create-form";
      import "@/app/styles/tokens.css";
      import "@/app/globals.css";
      const q=new URLSearchParams(location.search);
      createRoot(document.getElementById("app")).render(location.pathname==="/numbering/create"?
        <CanonicalNumberingCreateForm initialFrom="part" initialGoal="guided" returnTo={q.get("returnTo")||""}/> :
        q.has("files") ? <AssemblyBomDraft url={q.get("files")!} configurations={["標準","維修"]} editable graph
          initialView="files" initialConfiguration="維修" mainEntryKey={q.get("main")} independentPackageId={q.get("packageId")!}/> :
        <IndependentBomWorkspace bomId={q.get("bomId")!} selector={{kind:"work",id:q.get("id")!}}/>);`:
      `import React from "react";import{createRoot}from"react-dom/client";import{CanonicalDrawingChangeWorkspace}from"@/components/canonical-drawing-change-workspace";createRoot(document.getElementById("app")).render(<CanonicalDrawingChangeWorkspace drawingId={${JSON.stringify(drawingId)}} workId="${workId}" returnTo="/done"/>);`);
    const bundle=path.join(temporary,"bundle");
    await build({configFile:false,root,logLevel:"error",define:{process:JSON.stringify({env:{NODE_ENV:"development"},browser:true})},oxc:{jsx:{runtime:"automatic"}},
      resolve:{alias:[{find:/^(?:\.\/|@\/components\/)pdm-permission-provider$/u,replacement:permissions},{find:"@",replacement:path.join(root,"src")},{find:"next/navigation",replacement:navigation}]},
      build:{outDir:bundle,emptyOutDir:false,lib:{entry,name:"Dev129CanonicalSubmit",formats:["iife"],fileName:()=>"workspace.js"}}});
    const names=await fs.readdir(bundle),styles=names.filter(name=>name.endsWith(".css"));
    server=createServer(async(req,res)=>{
      try {
        const url=new URL(req.url,"http://127.0.0.1:"+server.address().port);
        if(url.pathname==="/" || createContext && ["/numbering/create","/numbering/assembly-boms/workspace","/parts"].includes(url.pathname)) {res.writeHead(200,{"content-type":"text/html; charset=utf-8"});return res.end(`<!doctype html><html lang="zh-Hant"><meta charset="utf-8">${styles.map(name=>`<link rel="stylesheet" href="/${name}">`).join("")}<div id="app"></div><script>globalThis.process={env:{NODE_ENV:"development"},browser:true};</script><script src="/workspace.js"></script></html>`);}
        const name=url.pathname.slice(1);
        if(names.includes(name)) {res.writeHead(200,{"content-type":name.endsWith(".css")?"text/css":"application/javascript"});return res.end(await fs.readFile(path.join(bundle,name)));}
        const method=req.method,init={method,headers:{...req.headers,"x-fixture-principal":req.headers["x-fixture-principal"]??"fixture"}};
        if(method!=="GET"&&method!=="HEAD"){init.body=Readable.toWeb(req);init.duplex="half";}
        const response=await dispatch(new Request(url,init));calls.push({method,path:url.pathname,status:response.status});
        // A configuration switch can abort a stale read before the route returns.
        if(method==="GET" && res.destroyed && response.ok){await response.body?.cancel();return;}
        res.writeHead(response.status,Object.fromEntries(response.headers));if(response.body)await pipeline(Readable.fromWeb(response.body),res);else res.end();
      }catch(error){errors.push(error.message);if(!res.headersSent)res.writeHead(500);res.end();}
    });
    await new Promise((resolve,reject)=>server.once("error",reject).listen(0,"127.0.0.1",resolve));
    const edge=process.platform==="win32"?path.join(process.env["ProgramFiles(x86)"]??"C:/Program Files (x86)","Microsoft/Edge/Application/msedge.exe"):null;
    browser=await chromium.launch({headless:true,...(edge?{executablePath:edge}:{})});
    const page=await browser.newPage();page.on("pageerror",error=>errors.push(error.stack??error.message));
    const origin="http://127.0.0.1:"+server.address().port;
    console.log(JSON.stringify({purpose:createContext?"DEV-129 BOM workspace user flows":"DEV-129 actual canonical workspace and submit transaction",port:server.address().port,ownerPid:process.pid,cleanup:"close own Edge/browser, listener and temporary bundle"}));
    await page.goto(origin+(createContext?"/numbering/assembly-boms/workspace?"+new URLSearchParams({workId,...createContext}):""));
    let receipt;
    try { receipt=await exercise({page,origin,calls}); }
    catch(error) {
      if(outputDirectory) {
        await fs.mkdir(outputDirectory,{recursive:true});
        await page.screenshot({path:path.join(outputDirectory,"failed-submit.png"),fullPage:true});
        await fs.writeFile(path.join(outputDirectory,"failed-submit.json"),JSON.stringify({calls,errors,body:await page.locator("body").innerText()},null,2)+"\n",{flag:"wx"});
      }
      throw error;
    }
    if(outputDirectory){await fs.mkdir(outputDirectory,{recursive:true});await fs.writeFile(path.join(outputDirectory,"submit-browser-requests.json"),JSON.stringify(calls,null,2)+"\n",{flag:"wx"});}
    assert.deepEqual(errors,[]);
    return {...receipt,browser:await browser.version(),scope:"actual canonical workspace/submit route/strict v2 package; fixture admission and reviewer provider"};
  }finally{
    await browser?.close();if(server?.listening)await new Promise(resolve=>server.close(resolve));
    if(path.dirname(temporary)!==temporaryBase || !path.basename(temporary).startsWith("dev129-submit-browser-"))throw new Error("SUBMIT_BROWSER_CLEANUP_SCOPE_INVALID");
    await fs.rm(temporary,{recursive:true,force:true});
  }
}
