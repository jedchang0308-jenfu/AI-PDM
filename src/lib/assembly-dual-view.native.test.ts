import {it,expect} from "vitest";
import path from "node:path";
import {pathToFileURL} from "node:url";
import fs from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {unzipSync,zipSync} from "fflate";
import {validateAssemblyArchive} from "./assembly-archive";
import {validateAssemblyAnalysisResult} from "./assembly-analysis-result";
import {readWindowsDpapiSecret} from "./windows-dpapi-secret-provider";

it.skipIf(!process.env.DEV129_NATIVE_SOURCE)("validates the v3 CAD source graph and native 2B quantities",async()=>{
  await import(/* @vite-ignore */ pathToFileURL(path.resolve("scripts/qc-dev129-bom-native.mjs")).href);
},120000);

it.skipIf(!process.env.DEV129_GRAPH_ARCHIVE)("retains a real CAD subassembly reference when its file is omitted",async()=>{
  const temporary=await fs.mkdtemp(path.resolve(".tmp/dev129-file-graph-native-"));
  try {
    const original=await fs.readFile(process.env.DEV129_GRAPH_ARCHIVE!);
    const files=unzipSync(original);
    const reader=path.resolve(process.env.DEV129_LIVE_EXTRACTOR!);
    const key=await readWindowsDpapiSecret(process.env.DEV129_DM_SECRET_REFERENCE!);
    const runtimeText=await fs.readFile("windows-service/tools/SolidWorksDocumentManagerRuntime.cs","utf8");
    const writable=runtimeText.replace(/(Enum\.ToObject\(parameters\[1\]\.ParameterType, documentType\),\s*)true,/u,"$1false,");
    expect(writable).not.toBe(runtimeText);
    const fixtureRuntime=path.join(temporary,"FixtureRuntime.cs"),author=path.join(temporary,"FixtureAuthor.exe");
    await fs.writeFile(fixtureRuntime,writable);
    execFileSync("C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe",[
      "/nologo","/platform:x64","/target:exe","/out:"+author,"/reference:System.dll","/reference:System.Core.dll",
      "/reference:System.Security.dll","/reference:System.Web.Extensions.dll",fixtureRuntime,path.resolve("scripts/dev129-bom-quantity-fixture.cs")
    ],{windowsHide:true,stdio:"pipe"});
    const results=[];
    for(const variant of ["complete","promote","missing"]){
      const selected={...files};if(variant==="missing")delete selected["crank sub.SLDASM"];
      const bytes=Buffer.from(zipSync(selected));
      const manifest=await validateAssemblyArchive({byteSize:bytes.length,readRange:async(start,end)=>bytes.subarray(start,end),
        stream:async function*(start=0,end=bytes.length){yield bytes.subarray(start,end);}});
      const directory=path.join(temporary,variant);await fs.mkdir(directory);
      for(const entry of manifest.entries.filter(entry=>!entry.directory)){
        const destination=path.resolve(directory,entry.relativePath);
        expect(destination.startsWith(directory+path.sep)).toBe(true);
        await fs.mkdir(path.dirname(destination),{recursive:true});await fs.writeFile(destination,selected[entry.relativePath]);
      }
      const main=manifest.entries.find(entry=>entry.relativePath==="UJoint.SLDASM")!;
      if(variant==="promote") {
        execFileSync(author,[directory,path.join(directory,"crank sub.SLDASM")],{
          windowsHide:true,input:JSON.stringify({key,display:"2"}),stdio:"pipe"});
        // Authoring changed the copied file. Bind the reader to its new hash.
        const entry=manifest.entries.find(entry=>entry.relativePath==="crank sub.SLDASM")!;
        const changed=await fs.readFile(path.join(directory,entry.relativePath));
        selected[entry.relativePath]=changed;
        const revised=Buffer.from(zipSync(selected));
        Object.assign(manifest,await validateAssemblyArchive({byteSize:revised.length,readRange:async(start,end)=>revised.subarray(start,end),
          stream:async function*(start=0,end=revised.length){yield revised.subarray(start,end);}}));
      }
      const request=path.join(temporary,variant+".json");
      await fs.writeFile(request,JSON.stringify({root:directory,entries:manifest.entries.filter(entry=>!entry.directory),mainEntryKey:main.entryKey,deliveryConfigurations:["Default"]}));
      const raw=JSON.parse(execFileSync(reader,[request],{windowsHide:true,encoding:"utf8",env:{...process.env,PDM_SOLIDWORKS_DOCUMENT_MANAGER_KEY:key}}));
      const result=validateAssemblyAnalysisResult(raw,manifest,main.entryKey,["Default"]);
      expect(result.parserVersion).toBe("solidworks-document-manager.assembly.v3");
      const subassembly=result.configurations[0].structure!.rows.find(row=>row.reference==="crank sub.SLDASM")!;
      expect(subassembly).toBeTruthy();
      if(variant==="missing") {expect(result.status).not.toBe("complete");expect(subassembly.entryKey).toBeNull();}
      else expect(result.status).toBe("complete");
      if(variant==="promote") {
        expect(subassembly.childDisplay).toBe("promote");
        expect(result.configurations[0].bom.rows.some(row=>row.entryKey===subassembly.entryKey)).toBe(false);
        expect(result.configurations[0].structure!.rows.some(row=>row.parentKey===subassembly.occurrenceKey)).toBe(true);
      }
      results.push({variant,archiveSha256:manifest.sha256,status:result.status,referenceStatus:result.configurations[0].references.status,sourceRows:result.configurations[0].structure!.rows.length,
        subassembly:{reference:subassembly.reference,entryKey:subassembly.entryKey,parentKey:subassembly.parentKey}});
    }
    const output=path.resolve(process.env.DEV129_GRAPH_OUTPUT!);await fs.mkdir(output,{recursive:true});
    await fs.writeFile(path.join(output,"source-graph.json"),JSON.stringify({sourceSha256:createHash("sha256").update(original).digest("hex"),results},null,2));
  } finally {await fs.rm(temporary,{recursive:true,force:true});}
},120000);
