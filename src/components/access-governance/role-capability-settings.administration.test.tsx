// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RoleCapabilitySettings } from "./role-capability-settings";

let root: Root;
let host: HTMLDivElement;
let revoked = false;
const fetcher = vi.fn<typeof fetch>();
const envelope = (data: unknown) => Response.json({
  contractVersion: "ai-pdm.role-policy-workspace.v4", data, correlationId: "smoke"
});

beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  history.replaceState({}, "", "/settings/workflow");
  sessionStorage.clear();
  revoked = false;
  fetcher.mockReset().mockImplementation(async input => {
    const url = String(input);
    if (url.startsWith("/api/settings/access/role-policies/workspace")) {
      if (revoked) return Response.json({ code: "auth_session_invalid" }, { status: 401 });
      return envelope({
        actorPrincipalId: "principal-admin", publicationFormat: "dynamic-policy-v2",
        active: { catalogVersion: "current", catalogSha256: "a".repeat(64) },
        groups: [{ groupId: "drawing", groupLabel: "圖面", groupOrder: 1,
          actionId: "view", actionLabel: "檢視", actionOrder: 1, code: "pdm.drawing.view" }],
        roles: [{ stableRoleId: "role-rd", roleCode: "rd", displayName: "研發",
          roleStatus: "active", permissions: [{ kind: "action", code: "pdm.drawing.view", allowed: true }] }],
        roleProfiles: [{ stableRoleId: "role-rd", permissionRoleId: "role-rd",
          presentationName: "研發", presentationOrder: 1, assignmentDisposition: "selectable" }],
        selectedDraft: null, admission: { read: true, edit: true, apply: true }
      });
    }
    if (url === "/api/settings/access/role-policies/drafts") {
      return envelope({ items: [], nextCursor: null });
    }
    throw new Error("Unexpected matrix request: " + url);
  });
  vi.stubGlobal("fetch", fetcher);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("shows the normal editable matrix and removes it after this session is revoked", async () => {
  await act(async () => root.render(<RoleCapabilitySettings />));
  expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([
    "/api/settings/access/role-policies/workspace",
    "/api/settings/access/role-policies/drafts"
  ]);
  expect(host.querySelector('table[aria-label="角色能力矩陣"]')).not.toBeNull();
  const create = [...host.querySelectorAll("button")].find(button => button.textContent === "建立草稿");
  expect(create?.disabled).toBe(false);
  revoked = true;
  await act(async () => {
    (host.querySelector('button[aria-label="重新整理"]') as HTMLButtonElement).click();
  });
  expect(host.querySelector('table[aria-label="角色能力矩陣"]')).toBeNull();
  expect([...host.querySelectorAll("button")].some(button => button.textContent === "建立草稿")).toBe(false);
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("登入或權限已變更，請重新登入。");
});
