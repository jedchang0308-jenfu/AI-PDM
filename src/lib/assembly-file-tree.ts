import type { AssemblyStructure } from "./assembly-analysis-result";
import { buildBomTree, type BomTreeRow } from "./assembly-bom-tree";

export function assemblyFileRows(structure: AssemblyStructure, mainEntryKey: string): BomTreeRow[] {
  const rows: BomTreeRow[] = structure.rows.map(row => ({ ...row, rowKey: row.occurrenceKey,
    partNumber: null,
    fileStatus: row.suppressed ? "suppressed" : row.virtual ? "embedded" : row.entryKey ? "found" : "missing",
    disposition: row.suppressed || row.entryKey ? "matched" : "missing" }));
  if (!structure.externalReferences.length) return rows;
  const parents = new Set(structure.externalReferences.map(edge => edge.parentKey));
  parents.delete(mainEntryKey);
  const instances = new Map<string, Map<string,BomTreeRow>>();
  const indexRow = (row: BomTreeRow) => {
    for (const key of [row.entryKey, row.rowKey]) {
      if (!key || !parents.has(key)) continue;
      const keys = instances.get(key);
      if (keys) keys.set(row.rowKey, row);
      else instances.set(key, new Map([[row.rowKey, row]]));
    }
  };
  for (const row of rows) indexRow(row);
  for (const [index, edge] of structure.externalReferences.entries()) {
    const parentKeys = edge.parentKey === mainEntryKey ? [mainEntryKey] : [...instances.get(edge.parentKey)?.values() ?? []]
      .filter(row => !edge.parentConfiguration || row.configuration === edge.parentConfiguration)
      .map(row => row.rowKey);
    for (const parentKey of parentKeys) {
      const row: BomTreeRow = { rowKey: `external:${index}:${parentKey}`, parentKey,
      entryKey: edge.entryKey, configuration: edge.configuration, reference: edge.reference,
      quantity: null, unit: null, fileStatus: edge.entryKey ? "found" : "missing",
      referenceKind: "geometry", disposition: edge.entryKey ? "matched" : "missing" };
      rows.push(row);indexRow(row);
    }
  }
  return rows;
}

export type AssemblyFileDependency = BomTreeRow & { ownerKey: string };

/** File instances form the tree. Additional file dependencies belong to their owner's details. */
export function assemblyFileView(rows: BomTreeRow[], mainEntryKey: string) {
  const instances=rows.filter(row=>row.referenceKind!=="geometry");
  const byKey=new Map(rows.map(row=>[row.rowKey,row]));
  const instanceKeys=new Set(instances.map(row=>row.rowKey));
  const target=(row:BomTreeRow)=>JSON.stringify([
    row.entryKey||(row.fileStatus==="embedded"?row.rowKey:row.reference?.replaceAll("\\","/").toLocaleLowerCase()),row.configuration
  ]);
  const covered=new Set(instances.filter(row=>row.fileStatus!=="suppressed")
    .map(row=>JSON.stringify([row.parentKey??mainEntryKey,target(row)])));
  const dependencies:AssemblyFileDependency[]=[];
  const seen=new Set<string>();
  for(const row of rows) {
    if(row.referenceKind!=="geometry")continue;
    if(covered.has(JSON.stringify([row.parentKey??mainEntryKey,target(row)])))continue;
    let ownerKey=row.parentKey??mainEntryKey;
    const visited=new Set<string>();
    while(byKey.get(ownerKey)?.referenceKind==="geometry" && !visited.has(ownerKey)) {
      visited.add(ownerKey);
      ownerKey=byKey.get(ownerKey)?.parentKey??mainEntryKey;
    }
    if(!instanceKeys.has(ownerKey))ownerKey=mainEntryKey;
    const identity=JSON.stringify([ownerKey,target(row)]);
    if(seen.has(identity))continue;
    seen.add(identity);
    dependencies.push({...row,ownerKey});
  }
  return groupFileInstances(instances,dependencies,mainEntryKey,target);
}

function groupFileInstances(rows:BomTreeRow[], dependencies:AssemblyFileDependency[], mainEntryKey:string,
  target:(row:BomTreeRow)=>string) {
  const tree=buildBomTree(rows,mainEntryKey);
  const signatures=new Map<string,string>();
  const visiting=new Set<string>();
  const dependenciesByOwner=new Map<string,AssemblyFileDependency[]>();
  for(const row of dependencies) {
    const list=dependenciesByOwner.get(row.ownerKey)??[];
    list.push(row);dependenciesByOwner.set(row.ownerKey,list);
  }
  function signature(row:BomTreeRow):string {
    const cached=signatures.get(row.rowKey);
    if(cached)return cached;
    if(visiting.has(row.rowKey))return row.rowKey;
    visiting.add(row.rowKey);
    const value=JSON.stringify([target(row),row.fileStatus,row.disposition,
      tree.children.get(row.rowKey)?.map(signature).sort() ?? [],
      dependenciesByOwner.get(row.rowKey)?.map(dep => [target(dep), dep.fileStatus]).sort() ?? []]);
    visiting.delete(row.rowKey);signatures.set(row.rowKey,value);
    return value;
  }
  const grouped:BomTreeRow[]=[];
  const displayed=new Map<string,BomTreeRow>();
  const aliases=new Map<string,string>();
  function aliasBranch(source:BomTreeRow,representative:BomTreeRow) {
    if(aliases.has(source.rowKey))return;
    const key=aliases.get(representative.rowKey)??representative.rowKey;
    aliases.set(source.rowKey,key);
    displayed.get(key)?.instanceKeys?.push(source.rowKey);
    const sort=(a:BomTreeRow,b:BomTreeRow)=>signature(a).localeCompare(signature(b));
    const sourceChildren=[...(tree.children.get(source.rowKey)??[])].sort(sort);
    const targetChildren=[...(tree.children.get(representative.rowKey)??[])].sort(sort);
    sourceChildren.forEach((child,index)=>aliasBranch(child,targetChildren[index]));
  }
  function group(siblings:BomTreeRow[]) {
    const groups=new Map<string,BomTreeRow[]>();
    for(const row of siblings) {
      if(aliases.has(row.rowKey))continue;
      const key=JSON.stringify([row.parentKey,signature(row)]),members=groups.get(key)??[];
      members.push(row);groups.set(key,members);
    }
    for(const members of groups.values()) {
      const first=members[0];
      const row={...first,instanceCount:members.length,instanceKeys:[first.rowKey]};
      grouped.push(row);displayed.set(first.rowKey,row);aliases.set(first.rowKey,first.rowKey);
      group(tree.children.get(first.rowKey)??[]);
      members.slice(1).forEach(member=>aliasBranch(member,first));
    }
  }
  group(tree.roots);group(tree.unresolved);
  const unique=new Map<string,AssemblyFileDependency>();
  for(const dependency of dependencies) {
    const ownerKey=aliases.get(dependency.ownerKey)??dependency.ownerKey;
    const key=JSON.stringify([ownerKey,target(dependency),dependency.fileStatus]);
    if(!unique.has(key))unique.set(key,{...dependency,ownerKey});
  }
  return {rows:grouped,dependencies:[...unique.values()]};
}
