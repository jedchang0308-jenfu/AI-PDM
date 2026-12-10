// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ cards: [] as any[], locate: null as any }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("./drawing-assembly-package-panel", () => ({ DrawingAssemblyPackagePanel: () => null }));
vi.mock("@/components/drawing-detail-preview", () => ({ DrawingDetailPreview: ({ cards }: { cards: any[] }) => { state.cards = cards; return <div />; } }));
vi.mock("@/components/drawing-recognition-workspace-panel", () => ({ DrawingRecognitionWorkspacePanel: ({ onEvidenceSelect }: any) => {
  state.locate = onEvidenceSelect; return null;
} }));
import { CanonicalDrawingChangeWorkspace, type DrawingWorkspacePayload } from "./canonical-drawing-change-workspace";
let root: Root | undefined, host: HTMLDivElement;
afterEach(async () => { if (root) await act(async () => root!.unmount()); host?.remove(); vi.unstubAllGlobals(); });
it("passes the exact source, page and rectangle to the 2D canvas, and clears stale focus for CAD-only evidence", async () => {
  vi.stubGlobal("React", React); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const work = { entityType: "drawing", entityId: "drawing", workId: "work", revisionId: "revision", rowVersion: 1,
    readonly: false, identity: { code: "A0054-M01" }, payload: {}, files: [] } as DrawingWorkspacePayload;
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: work, meta: { contractToken: "contract" } })));
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => root!.render(<CanonicalDrawingChangeWorkspace drawingId="drawing" workId="work" initialData={work} />));
  const geometry = { coordinateSpace: "normalized_page", origin: "top_left", x: .4, y: .8, width: .1, height: .02 };
  await act(async () => state.locate({ sessionId: "session", sourceId: "pdf", fileName: "drawing.pdf", sourceRole: "pdf",
    pageNumber: 2, geometry, locatable: true }));
  let card = state.cards.find(card => card.kind === "two-d");
  expect(card.media).toMatchObject({ pageNumber: 2, focusRegion: { x: .4, y: .8, width: .1, height: .02 }, renderPdfPage: true });
  expect(card.media.href).toContain("/session/sources/pdf/content");
  await act(async () => state.locate({ sessionId: "session", sourceId: "cad", fileName: "model.SLDASM", sourceRole: "cad_3d", geometry: null, locatable: false }));
  card = state.cards.find(card => card.kind === "two-d");
  expect(card.media.focusRegion).toBeUndefined();
  expect(card.media.href).toContain("/session/sources/pdf/content");
});
