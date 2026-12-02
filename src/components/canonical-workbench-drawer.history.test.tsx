// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { CanonicalWorkbenchDetailDto } from "@/lib/pdm-canonical-workbench-contract";
vi.mock("./pdm-entity-detail-drawer", () => ({ PdmEntityDetailDrawer: ({children}: {children: React.ReactNode}) => <div>{children}</div> }));
vi.mock("./drawing-assembly-package-panel", () => ({ DrawingAssemblyPackagePanel: () => <div data-testid="assembly">組立包</div> }));
vi.mock("./drawing-detail-preview", () => ({ DrawingDetailPreview: () => <div>指定版次預覽</div> }));
import { CanonicalWorkbenchDrawer } from "./canonical-workbench-drawer";
let root: Root, container: HTMLDivElement;
const onOpenPart = vi.fn();
const matrix = {rootId:"root",rootCode:"A0054",matrixEtag:"etag",drawings:[{id:"drawing",number:"A0054-M01",detailHref:"/drawing-detail"}],parts:[{id:"part",number:"A0054-P01",detailHref:"/part-detail"}],cells:[{drawingNumberId:"drawing",partNumberId:"part",drawingNumber:"A0054-M01",partNumber:"A0054-P01",relationType:"manufacturing_basis" as const}]};
const detail: CanonicalWorkbenchDetailDto = {data:{row:{rowKey:"row",entityType:"drawing",entityId:"drawing",code:"A0054-M01",name:"組立圖",layer:"rd",layerLabel:"研發版 0.1",revision:"0.1",drawingVersions:{available:{id:"rev",label:"研發版 0.1"},inProgress:false},dataState:"available",dataStateLabel:"可使用",handling:"none",handlingLabel:"無須處理",blockerReason:null,detailHref:"/detail",rowVersion:1,basisState:null,actions:[]},presentation:{kind:"drawing",surface:"drawer_minimal",fields:[],files:[],recognition:{partAttributes:[],revisionMetadata:[],controlledNotes:[],engineeringEvidence:[]},history:[{id:"rev",drawingId:"drawing",revision:"0.1",layerLabel:"研發版"}],relationMatrix:matrix,preview:{state:"missing",media:null,sourceType:"none",sourceLabel:"",sourceDrawingNumber:null,sourceRevision:null,alt:""},previews:[{kind:"three-d",title:"3D 模型",state:"missing",fileName:null,stateTitle:"無預覽",stateText:"",downloadHref:null,mediaHref:null,retryCommandRef:null},{kind:"two-d",title:"2D 圖面",state:"missing",fileName:null,stateTitle:"無預覽",stateText:"",downloadHref:null,mediaHref:null,retryCommandRef:null}]}},meta:{contractToken:"contract",correlationId:"test"}};
beforeEach(()=>{vi.stubGlobal("React",React);vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);onOpenPart.mockClear();vi.stubGlobal("fetch",vi.fn(async()=>Response.json({data:{revision:{revision:"0.1",lifecycleState:"rd_controlled"},files:[]},meta:{readOnly:true}})));container=document.createElement("div");document.body.append(container);root=createRoot(container);});
afterEach(async()=>{await act(async()=>root.unmount());container.remove();vi.unstubAllGlobals();});
async function render(value=detail){await act(async()=>root.render(<CanonicalWorkbenchDrawer detail={value} loading={false} error="" width={900} canManageAttachments={false} historyRevisionId="rev" onHistoryRevisionChange={vi.fn()} onStartResize={vi.fn()} onClose={vi.fn()} onAction={vi.fn()} onManageAttachments={vi.fn()} onPartPreviewCommitted={vi.fn()} onBeforeCreate={()=>true} onOpenMatrixDrawing={vi.fn()} onOpenMatrixPart={onOpenPart} onDeleteWork={async()=>null} onDraftBundleDeleted={vi.fn()}/>));}
it("adds the existing readonly matrix after the exact available revision and assembly package",async()=>{
 await render();const history=container.querySelector('.canonical-history-detail')!;const relation=container.querySelector('.canonical-drawer-matrix')!;
 expect(history.textContent).toContain("目前可用版");expect(relation.textContent).toContain("A0054 目前圖料關聯");expect(history.compareDocumentPosition(relation)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 expect(relation.querySelector('td')?.textContent).toContain("製造");expect(relation.querySelector('.canonical-drawer-section-actions')?.textContent).toBe("");
 const part=[...relation.querySelectorAll('button')].find(b=>b.textContent?.includes('A0054-P01'))!;await act(async()=>part.click());expect(onOpenPart).toHaveBeenCalledWith('/part-detail');
 expect(vi.mocked(fetch).mock.calls.every(([,init])=>!init?.method||init.method==='GET')).toBe(true);
});
it.each([{sectionsPending:true},{sectionsError:"關聯讀取失敗"}])("does not display stale relations before supplemental data is available: %j",async state=>{
 await render({...detail,data:{...detail.data,...state}});expect(container.querySelector('.canonical-drawer-matrix')).toBeNull();expect(container.querySelector('[role="status"], [role="alert"]')).not.toBeNull();
});
