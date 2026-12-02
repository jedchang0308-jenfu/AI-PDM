// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const projection = vi.hoisted(() => ({ pages: {}, actions: { "approval.inbox.view": true } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/approvals", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ children, prefetch: _prefetch, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { prefetch?: boolean }) => <a {...props}>{children}</a> }));
vi.mock("./pdm-permission-provider", () => ({ usePdmPermissions: () => ({ state: { kind: "ready", projection } }) }));
import { SidebarNav } from "./sidebar-nav";
import { notifyPdmApprovalInboxChanged } from "@/lib/pdm-current-user-client";
import { invalidatePdmPermissions } from "@/lib/pdm-permission-client";
let container: HTMLDivElement, root: Root;
const fetcher = vi.fn<typeof fetch>();
let pending = 1;
beforeEach(() => {
  vi.stubGlobal("React", React); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  invalidatePdmPermissions("logout"); pending = 1; fetcher.mockReset();
  fetcher.mockImplementation(async input => Response.json(String(input).includes("view=count") ? { summary: { pending } } : {}));
  vi.stubGlobal("fetch", fetcher);
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); localStorage.clear(); invalidatePdmPermissions("logout"); vi.unstubAllGlobals(); });
const render = () => act(async () => root.render(<SidebarNav />));
const badge = () => container.querySelector('a[href="/approvals"]')!;
it("refreshes the mounted sidebar from 1 to 0 after a successful review without reload", async () => {
  await render(); expect(badge().getAttribute("aria-label")).toBe("審核工作台，1 件待審");
  pending = 0;
  await act(async () => notifyPdmApprovalInboxChanged());
  expect(badge().getAttribute("aria-label")).toBe("審核工作台");
  expect(fetcher.mock.calls.filter(([url]) => String(url).includes("view=count"))).toHaveLength(2);
});
it("ignores an older pending-count response after a newer refresh completed", async () => {
  await render();
  let finish!: (value: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
  await act(async () => notifyPdmApprovalInboxChanged());
  pending = 0; await act(async () => notifyPdmApprovalInboxChanged());
  expect(badge().getAttribute("aria-label")).toBe("審核工作台");
  await act(async () => finish(Response.json({ summary: { pending: 1 } })));
  expect(badge().getAttribute("aria-label")).toBe("審核工作台");
});
