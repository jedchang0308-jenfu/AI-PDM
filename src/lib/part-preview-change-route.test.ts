import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ change: vi.fn(), boundary: vi.fn() }));
vi.mock("@/lib/number-state-flow-feature", () => ({ isPartWorkbenchPreviewGalleryV1Enabled: () => true }));
vi.mock("@/lib/jenfu-principal-http", () => ({ principalSessionTokenFromRequest: () => "session" }));
vi.mock("@/lib/pdm-principal-dev087-route", () => ({ withPrincipalDev087Route: mock.boundary }));
vi.mock("@/lib/part-preview-change", () => ({ changePartPreview: mock.change }));
import { POST as upload } from "@/app/api/parts/[partNumber]/preview-image/route";
import { POST as reset } from "@/app/api/parts/[partNumber]/preview-image/reset/route";
const tx = {}, verified = {};
beforeEach(() => {
  vi.clearAllMocks();
  mock.boundary.mockImplementation((_request, _token, _policy, execute) => execute(tx, verified));
  mock.change.mockResolvedValue({ staged: true, workId: "work", workRowVersion: 3, settingRowVersion: 1 });
});
it("binds preview upload to the Principal transaction and both concurrency versions", async () => {
  const body = new FormData();
  body.set("file", new File(["image"], "preview.png", { type: "image/png" }));
  body.set("expectedRowVersion", "1");
  body.set("expectedWorkVersion", "2");
  const response = await upload(new Request("http://localhost/api/parts/P01/preview-image", {
    method: "POST", headers: { "idempotency-key": "upload-one", "x-pdm-work-id": "work-one", "x-pdm-edit-token": "p".repeat(32), "x-pdm-edit-generation": "2" }, body
  }), { params: Promise.resolve({ partNumber: "P01" }) });
  expect(await response.json()).toMatchObject({ data: { staged: true, workRowVersion: 3 } });
  expect(mock.boundary.mock.calls[0][2]).toMatchObject({ permissionCode: "numbering.attachments.manage", resourceGroup: "part", readOnly: false });
  expect(mock.change).toHaveBeenCalledWith(tx, verified, expect.objectContaining({
    partNumber: "P01", expectedRowVersion: 1, expectedWorkVersion: 2, idempotencyKey: "upload-one", file: expect.any(File), edit: { workId: "work-one", proof: { token: "p".repeat(32), generation: 2 } }
  }));
});
it("binds reset to the same command without an uploaded asset", async () => {
  const response = await reset(new Request("http://localhost/api/parts/P01/preview-image/reset", {
    method: "POST", headers: { "idempotency-key": "reset-one" }, body: JSON.stringify({ expectedRowVersion: 1, expectedWorkVersion: 2 })
  }), { params: Promise.resolve({ partNumber: "P01" }) });
  expect(response.status).toBe(200);
  expect(mock.change).toHaveBeenCalledWith(tx, verified, {
    partNumber: "P01", expectedRowVersion: 1, expectedWorkVersion: 2, idempotencyKey: "reset-one", edit: null
  });
});
