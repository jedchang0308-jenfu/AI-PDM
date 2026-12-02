import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ access: vi.fn(), contract: vi.fn(), handoff: vi.fn(), preview: vi.fn() }));
vi.mock("@/lib/platform-command-context", () => ({ requireNumberingPlatformCommandAsync: mocks.access }));
vi.mock("@/lib/pdm-workbench-authority-control", () => ({ verifyCanonicalWorkbenchCommandContract: mocks.contract }));
vi.mock("@/lib/db-async-provider", () => ({ getAsyncDatabaseClient: () => ({}) }));
vi.mock("@/lib/drawing-recognition-part-work-handoff", () => ({ handoffDrawingRecognitionToPartWorks: mocks.handoff, getDrawingRecognitionPartWorkHandoffProjection:mocks.preview }));
import { POST } from "../app/api/numbering/recognition-sessions/[sessionId]/handoff/route";
const valid = { expectedRowVersion: 3, expectedSourceSetFingerprint: "source", expectedRelationScopeFingerprint: "relation",
  expectedWorkScopeFingerprint: "work-version", commonValues: [], overrides: [{ partId: "part", fieldKey: "material", intent: "value", value: "TBD", conflictResolution: "use_recognition" }] };
const context = { params: Promise.resolve({ sessionId: "session-one" }) };
function request(body: string) { return new Request("https://ai-pdm.test/api/numbering/recognition-sessions/session-one/handoff", {
  method: "POST", headers: { "content-type": "application/json" }, body }); }
beforeEach(() => {
  vi.clearAllMocks();
  mocks.access.mockResolvedValue({ company: { companyId: "company" }, actor: { pdmUserId: "actor" }, metadata: { idempotencyKey: "key" } });
  mocks.handoff.mockResolvedValue({ eventId: "event", workMutationCount: 1 });
  mocks.preview.mockResolvedValue({ownerConflicts:[],sourceConflicts:[]});
});
it("carries the exact preview work version and per-field human choice through the HTTP route", async () => {
  const response = await POST(request(JSON.stringify(valid)), context);
  expect(response.status).toBe(200);
  expect(mocks.handoff).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "session-one", companyId: "company", actorId: "actor",
    expectedWorkScopeFingerprint: "work-version", draft: { commonValues: [], overrides: valid.overrides } }));
});
it("requires a preview work version before any domain mutation", async () => {
  const response = await POST(request(JSON.stringify({ ...valid, expectedWorkScopeFingerprint: "" })), context);
  expect(response.status).toBe(400); expect(mocks.handoff).not.toHaveBeenCalled();
});
it("previews the per-transfer owner choice without invoking the write command", async () => {
  const ownerAssignments = [{candidateId:"candidate",partId:"part"}];
  const response = await POST(request(JSON.stringify({...valid,previewOnly:true,ownerAssignments})),context);
  expect(response.status).toBe(200); expect(mocks.handoff).not.toHaveBeenCalled();
  expect(mocks.preview).toHaveBeenCalledWith(expect.objectContaining({draft:{commonValues:[],overrides:valid.overrides,ownerAssignments},
    expected:{rowVersion:3,sourceSetFingerprint:"source",relationScopeFingerprint:"relation",workScopeFingerprint:"work-version"}}));
});
it("reports malformed JSON as a client error", async () => {
  expect((await POST(request("{"), context)).status).toBe(400);
  expect(mocks.handoff).not.toHaveBeenCalled();
});
it("retains the upstream access denial without parsing target resources", async () => {
  mocks.access.mockResolvedValue({ response: new Response(null, { status: 403 }) });
  expect((await POST(request(JSON.stringify(valid)), context)).status).toBe(403);
  expect(mocks.contract).not.toHaveBeenCalled(); expect(mocks.handoff).not.toHaveBeenCalled();
});
