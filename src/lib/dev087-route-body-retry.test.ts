import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({
  partUpdate: vi.fn(async (..._args: unknown[]) => ({})),
  drawingUpdate: vi.fn(async (..._args: unknown[]) => ({})),
  partCreate: vi.fn(async (..._args: unknown[]) => ({})),
  drawingCreate: vi.fn(async (..._args: unknown[]) => ({})),
  voidRequest: vi.fn(async (..._args: unknown[]) => ({})),
}));
vi.mock("@/lib/jenfu-principal-http", () => ({
  principalSessionTokenFromRequest: () => "test",
  principalRequestFailure: () => Response.json({}, { status: 401 }),
}));
vi.mock("@/lib/pdm-dev087-route", () => ({
  dev087Json: async (request: Request) => request.json().catch(() => ({})),
  dev087CommandContext: () => ({}),
  dev087Success: (value: unknown) => Response.json(value),
}));
vi.mock("@/lib/pdm-principal-dev087-route", () => ({
  // A serializable transaction can invoke its callback again.
  withPrincipalDev087Route: async (_request: Request, _token: string, _policy: unknown,
    execute: (tx: object, verified: object, capability: object) => Promise<Response>) => {
    await execute({}, {}, {});
    return execute({}, {}, {});
  },
}));
vi.mock("@/lib/part-change-work", () => ({
  PartChangeWorkService: class {
    updatePrincipal = calls.partUpdate;
    createPrincipal = calls.partCreate;
  },
}));
vi.mock("@/lib/drawing-revision-work", () => ({
  DrawingRevisionWorkService: class {
    updatePrincipal = calls.drawingUpdate;
    createPrincipal = calls.drawingCreate;
    requestVoidPrincipal = calls.voidRequest;
  },
}));

import { PATCH as patchPart } from "@/app/api/pdm/part-change-works/[workId]/route";
import { PATCH as patchDrawing } from "@/app/api/pdm/drawing-revision-works/[workId]/route";
import { POST as createPart } from "@/app/api/pdm/parts/[partId]/change-works/route";
import { POST as createDrawing } from "@/app/api/pdm/drawings/[drawingId]/revision-works/route";
import { POST as voidDrawing } from "@/app/api/pdm/drawing-rd-branches/[branchId]/void-requests/route";

describe("DEV-137 request bodies on transaction retry", () => {
  it.each([
    ["part update", patchPart, calls.partUpdate, { partName: "test" }, 1],
    ["drawing update", patchDrawing, calls.drawingUpdate, { revisionNote: "test" }, 1],
    ["part create", createPart, calls.partCreate, { initialPayload: { partName: "test" } }, 3],
    ["drawing create", createDrawing, calls.drawingCreate, { revisionNote: "test" }, 1],
    ["drawing void", voidDrawing, calls.voidRequest, { rowKey: "cw_test" }, 1],
  ] as const)("%s retains the same body on both attempts", async (_, handler, call, body, index) => {
    call.mockClear();
    const request = new Request("https://pdm.test/api", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    const params = Promise.resolve({ workId: "id", partId: "id", drawingId: "id", branchId: "id" });
    const response = await handler(request, { params });
    expect(response.status).toBe(200);
    expect(call).toHaveBeenCalledTimes(2);
    const expected = "initialPayload" in body ? body.initialPayload : "rowKey" in body ? body.rowKey : body;
    expect(call.mock.calls[0]?.[index]).toEqual(expected);
    expect(call.mock.calls[1]?.[index]).toEqual(call.mock.calls[0]?.[index]);
  });
});
