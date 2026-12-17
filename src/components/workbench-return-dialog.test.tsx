// @vitest-environment jsdom
import React, { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkbenchReturn, WorkbenchReturnDialog } from "@/components/workbench-return-dialog";

function Harness({ save, release, leave }: { save: () => Promise<boolean>; release: () => Promise<boolean>; leave: () => void }) {
  const [value, setValue] = useState("2");
  const navigation = useWorkbenchReturn({ dirty: value !== "2", save, release, leave });
  return <><label>用量<input aria-label="用量" value={value} onChange={event => setValue(event.target.value)} /></label>
    <button onClick={() => navigation.request()}>返回</button>{navigation.error && <p role="alert">{navigation.error}</p>}
    <WorkbenchReturnDialog state={navigation} /></>;
}
let root: Root, container: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("React", React); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  HTMLDialogElement.prototype.showModal = function() { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function() { this.removeAttribute("open"); };
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
const mount = async (props: Parameters<typeof Harness>[0]) => act(async () => root.render(<Harness {...props} />));
async function click(label: string) {
  const button = [...container.querySelectorAll("button")].find(element => element.textContent === label);
  expect(button, label).toBeDefined(); await act(async () => button!.click());
}
async function change() {
  const input = container.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "4");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
describe("shared workbench return behavior", () => {
  it("continues editing without saving or releasing and retains typed input", async () => {
    const save = vi.fn(), release = vi.fn(), leave = vi.fn(); await mount({ save, release, leave });
    await change(); await click("返回"); expect(container.querySelector("dialog[open]")).not.toBeNull();
    expect(document.activeElement?.textContent).toBe("繼續編輯");
    expect(container.querySelector("dialog .primary-button")?.textContent).toBe("儲存並返回");
    await click("繼續編輯");
    expect(container.querySelector("dialog")).toBeNull(); expect(container.querySelector("input")!.value).toBe("4");
    expect(save).not.toHaveBeenCalled(); expect(release).not.toHaveBeenCalled(); expect(leave).not.toHaveBeenCalled();
  });
  it("saves and receives a successful release before navigating", async () => {
    const calls: string[] = [];
    await mount({ save: async () => { calls.push("saved"); return true; }, release: async () => { calls.push("released"); return true; }, leave: () => { calls.push("returned"); } });
    await change(); await click("返回"); await click("儲存並返回"); expect(calls).toEqual(["saved", "released", "returned"]);
  });
  it("discards only local changes and returns without saving", async () => {
    const save = vi.fn(), release = vi.fn().mockResolvedValue(true), leave = vi.fn(); await mount({ save, release, leave });
    await change(); await click("返回"); await click("放棄修改並返回");
    expect(leave).toHaveBeenCalledTimes(1); expect(save).not.toHaveBeenCalled(); expect(release).toHaveBeenCalledTimes(1);
  });
  it("keeps the page and input after a rejected save", async () => {
    const release = vi.fn(), leave = vi.fn(); await mount({ save: async () => false, release, leave });
    await change(); await click("返回"); await click("儲存並返回");
    expect(container.querySelector("dialog")).toBeNull(); expect(container.querySelector("input")!.value).toBe("4");
    expect(release).not.toHaveBeenCalled(); expect(leave).not.toHaveBeenCalled();
  });
  it("returns directly when unchanged and stays after a failed release", async () => {
    const save = vi.fn(), release = vi.fn().mockResolvedValue(false), leave = vi.fn(); await mount({ save, release, leave });
    await click("返回"); expect(container.querySelector('[role="alert"]')?.textContent).toContain("無法釋放編輯權");
    expect(save).not.toHaveBeenCalled(); expect(leave).not.toHaveBeenCalled();
  });
});
