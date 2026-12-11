import { describe, expect, it } from "vitest";
import { buildBomTree, bomNeedsAttention, type BomTreeRow } from "./assembly-bom-tree";

function row(key: string, parent: string | null): BomTreeRow {
  return { rowKey: key, parentKey: parent, configuration: "Default", quantity: "1", unit: "EA", disposition: "matched" };
}

describe("assembly tree provenance", () => {
  it("keeps unknown CAD inclusion pending even when its Part is matched",()=>{
    expect(bomNeedsAttention({...row("part","main"),includedInBom:null})).toBe(true);
    expect(bomNeedsAttention({...row("part","main"),includedInBom:true})).toBe(false);
    expect(bomNeedsAttention({...row("part","main"),includedInBom:false,quantityChange:{reason:"needs_review"}})).toBe(false);
  });
  it("keeps repeated parts under their direct parent", () => {
    const tree = buildBomTree([row("left", "main"), row("right", "main"), row("bolt-left", "left"), row("bolt-right", "right")], "main");
    expect(tree.roots.map(item => item.rowKey)).toEqual(["left", "right"]);
    expect(tree.children.get("left")?.map(item => item.rowKey)).toEqual(["bolt-left"]);
    expect(tree.children.get("right")?.map(item => item.rowKey)).toEqual(["bolt-right"]);
  });
  it("retains orphan and cyclic components as unresolved", () => {
    const tree = buildBomTree([row("good", "main"), row("missing", "absent"), row("a", "b"), row("b", "a")], "main");
    expect(tree.roots.map(item => item.rowKey)).toEqual(["good"]);
    expect(tree.unresolved.map(item => item.rowKey)).toEqual(["missing", "a"]);
    expect(tree.children.get("a")?.[0].rowKey).toBe("b");
  });
});
