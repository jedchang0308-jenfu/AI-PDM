import {expect,it} from "vitest";
import {jointRefs} from "./drawing-joint-parts";
import {completeDrawingChangeImpact,normalizeDrawingChangeImpact} from "./drawing-change-impact";

it("A16/A21 rejects duplicate work, versionless and duplicate member references",()=>{
  const row={partId:"p",workId:"w",rowVersion:1};
  for(const invalid of [[row,row],[row,{...row,partId:"q"}],[{...row,rowVersion:0}],{}])
    expect(()=>jointRefs(invalid)).toThrow();
  expect(jointRefs([{...row,headers:{}}])).toEqual([row]);
});
it("A12/A17/A18 preserves explicit pairs in any order and rejects duplicate, missing and unrelated mappings",()=>{
  const impact={formState:"confirmed_impact",fitState:"no_impact",functionState:"no_impact",
    reasonCategory:"other",affectedPartNumberIds:["p1","p2","p3"]};
  const a={sourcePartNumberId:"p3",reservedPartNumber:"A0001-P06"};
  const b={sourcePartNumberId:"p2",reservedPartNumber:"A0001-P07"};
  const apply=(replacements:unknown[])=>completeDrawingChangeImpact(normalizeDrawingChangeImpact({...impact,replacements}));
  expect(apply([a,b]).replacements).toMatchObject([a,b]);
  expect(apply([b,a]).replacements).toMatchObject([b,a]);
  for (const invalid of [[],[a,{...b,sourcePartNumberId:"p3"}],[a,{...b,reservedPartNumber:a.reservedPartNumber}],
    [a,{...b,sourcePartNumberId:"p4"}],[a,{...b,reservedPartNumber:""}]]) expect(()=>apply(invalid)).toThrow();
});

it("A24 summarizes final values only, including attachments and intentional blanks",async()=>{
  const {jointSummary}=await import("./drawing-joint-summary");
  expect(jointSummary("P02",{partName:"舊名",colorLabel:"黑色",materialLabel:"SUS304"},
    {partName:"新名",colorLabel:null,materialLabel:"SUS304",attachmentAdditions:[{name:"圖.pdf"}]}))
    .toEqual(["P02　品名 舊名 → 新名","P02　顏色 黑色 → 空白","P02　新增 圖.pdf"]);
});

it("A24/A26 displays the provided drawing codes and never exposes unknown relation IDs",async()=>{
  const {jointSummary}=await import("./drawing-joint-summary");
  const basis={drawingNumberId:"internal-primary",relationType:"manufacturing_basis"};
  const ref={drawingNumberId:"internal-reference",relationType:"reference"};
  const payload={relationChange:{baseline:[basis],proposed:[basis,ref]}};
  const codes=new Map([[basis.drawingNumberId,"A0002-M01"],[ref.drawingNumberId,"A0002-R99"]]);
  expect(jointSummary("P01",{},{...payload},[],codes)).toEqual([
    "P01　圖料關聯 A0002-M01 製造 → A0002-M01 製造、A0002-R99 參考"
  ]);
  codes.delete(ref.drawingNumberId);
  expect(jointSummary("P01",{},payload,[],codes)[0]).toMatch(/圖號未提供 參考$/);
});
