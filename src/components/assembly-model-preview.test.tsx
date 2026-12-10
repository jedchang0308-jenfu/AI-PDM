// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { AssemblyModelPreview } from "./assembly-model-preview";

it("loads a compact PNG lazily and never shows a previous source as the new preview",async()=>{
  const host=document.createElement("div"),root=createRoot(host);document.body.append(host);
  try {
    await act(async()=>root.render(<AssemblyModelPreview href="/protected?hash=old" name="Part" fallback={<span>類型</span>}/>));
    expect(host.querySelector("img")?.getAttribute("loading")).toBe("lazy");
    expect(host.querySelector('[role="status"]')).not.toBeNull();
    await act(async()=>host.querySelector("img")!.dispatchEvent(new Event("load")));
    expect(host.firstElementChild?.getAttribute("data-ready")).toBe("true");
    expect(host.textContent).not.toContain("類型");
    await act(async()=>root.render(<AssemblyModelPreview href="/protected?hash=new" name="Part" fallback={<span>類型</span>}/>));
    expect(host.firstElementChild?.getAttribute("data-ready")).toBe("false");
    await act(async()=>host.querySelector("img")!.dispatchEvent(new Event("error")));
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(host.textContent).toContain("類型");
  } finally {await act(async()=>root.unmount());host.remove();}
});
it("loads the detail image eagerly",async()=>{
  const host=document.createElement("div"),root=createRoot(host);
  try {await act(async()=>root.render(<AssemblyModelPreview href="/protected" name="Part" large/>));
    expect(host.querySelector("img")?.getAttribute("loading")).toBe("eager");
    expect(host.querySelector("img")?.alt).toContain("Part");
  } finally {await act(async()=>root.unmount());}
});
