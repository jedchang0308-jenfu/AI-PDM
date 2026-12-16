import React from "react";
import { afterAll, expect, it, vi } from "vitest";
import page from "@/app/numbering/assembly-boms/workspace/page";
import { AssemblyBomWorkspace } from "./assembly-bom-workspace";
import { IndependentBomWorkspace } from "./independent-bom-workspace";

vi.stubGlobal("React", React);
afterAll(() => vi.unstubAllGlobals());
const open = (query: Record<string, string | string[] | undefined>) => page({ searchParams: Promise.resolve(query) });

it("locates the exact legacy package and configuration without treating them as a BOM identity", async () => {
  const result = await open({ workId: "old", packageId: "pkg", configuration: "組態二", node: "row", returnTo: "/parts" });
  expect(result.type).toBe(AssemblyBomWorkspace);
  expect(result.props).toMatchObject({ packageId: "pkg", initialConfiguration: "組態二", returnTo: "/parts" });
});

it.each(["revision", "review", "work"])("retains the exact %s selector and limits return navigation to the app", async kind => {
  const result = await open({ bomId: "bom", kind, id: "fixed", returnTo: "//outside.invalid" });
  expect(result.type).toBe(IndependentBomWorkspace);
  expect(result.props).toMatchObject({ bomId: "bom", selector: { kind, id: "fixed" }, returnTo: "/numbering/assembly-boms" });
});

it.each([
  { bomId: "bom", kind: "revision" }, { bomId: "bom", id: "fixed" },
  { bomId: "bom", kind: "review", id: ["first", "second"] },
  { bomId: "bom", packageId: "pkg" }, { packageId: "pkg", configuration: ["a", "b"] },
])("never substitutes the latest work for ambiguous links %o", async query => {
  expect((await open(query)).props.role).toBe("alert");
});
