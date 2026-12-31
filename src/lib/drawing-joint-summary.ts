const labels = Object.entries({
  partName:"品名",customSpecification:"規格",materialLabel:"材質",colorLabel:"顏色",surfaceTreatment:"表面處理",
  variantNote:"個別備註",itemKind:"料件類型",isUniversal:"通用料"
});
type Fields = Record<string,unknown>;
function display(value:unknown) {
  if(value===false) return "否";
  if(value===true) return "是";
  if(value==="manufactured") return "自製";
  if(value==="purchased") return "外購";
  return String(value ?? "") || "空白";
}
export function jointSummary(number:string, before:Fields, after:Fields, extra:string[]=[], codes?:ReadonlyMap<string,string>) {
  const changes: string[] = [];
  for (const [key, label] of labels) {
    const from = display(before[key]), to = display(after[key]);
    if (from !== to) changes.push(label + " " + from + " → " + to);
  }
  for(const [key,label] of [["attachmentAdditions","新增"],["attachmentRemovals","移除"],["attachmentRestorations","復原"]]){
    const files=after[key];
    if(Array.isArray(files)) for(const file of files) changes.push(label+" "+file.name);
  }
  const links=after.relationChange as {baseline:Link[];proposed:Link[]}|undefined;
  if(links) changes.push("圖料關聯 "+describeLinks(links.baseline,codes)+" → "+describeLinks(links.proposed,codes));
  return [...changes,...extra].filter(Boolean).map(line=>number+"　"+line);
}
type Link={drawingNumberId:string;relationType:string};
export function describeLinks(links:Link[],codes?:ReadonlyMap<string,string>) {
  return links.map(l=>(codes?.get(l.drawingNumberId) ?? "圖號未提供")+" "+(l.relationType==="reference"?"參考":"製造")).join("、") || "無";
}
