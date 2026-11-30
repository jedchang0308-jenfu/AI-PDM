import { describe, expect, it } from "vitest";
import { needsQueuedBrowserBaselineResume, shouldAcceptRecognitionProjection, shouldShowSharedNativePdfOcrStatus } from "./drawing-recognition-workspace-panel";

describe("DEV-122 queued browser baseline recovery", () => {
  it("resumes only a queued session with a pending client adapter", () => {
    expect(needsQueuedBrowserBaselineResume({
      status: "queued",
      pendingClientAdapters: [{ sourceId: "pdf-one" }]
    })).toBe(true);
    expect(needsQueuedBrowserBaselineResume({
      status: "queued",
      sharedNativeWorkPending: true,
      pendingClientAdapters: [{ sourceId: "pdf-one" }]
    })).toBe(false);
    expect(needsQueuedBrowserBaselineResume({ status: "queued", pendingClientAdapters: [] })).toBe(false);
    expect(needsQueuedBrowserBaselineResume({
      status: "extracting",
      pendingClientAdapters: [{ sourceId: "pdf-one" }]
    })).toBe(false);
    expect(needsQueuedBrowserBaselineResume({
      status: "review_ready",
      pendingClientAdapters: [{ sourceId: "pdf-one" }]
    })).toBe(false);
  });
});

describe("DEV-131 recognition projection ordering", () => {
  it("ignores a late poll response after a newer PDF result was committed", () => {
    expect(shouldAcceptRecognitionProjection({ id: "session", rowVersion: 5 }, { id: "session", rowVersion: 4 })).toBe(false);
    expect(shouldAcceptRecognitionProjection({ id: "session", rowVersion: 5 }, { id: "session", rowVersion: 5 })).toBe(true);
    expect(shouldAcceptRecognitionProjection({ id: "old-session", rowVersion: 20 }, { id: "new-session", rowVersion: 1 })).toBe(true);
  });

  it("shows only the compact PDF status while company native work is pending", () => {
    expect(shouldShowSharedNativePdfOcrStatus({ sharedNativeWorkPending: true })).toBe(true);
    expect(shouldShowSharedNativePdfOcrStatus({ sharedNativeWorkPending: false })).toBe(false);
    expect(shouldShowSharedNativePdfOcrStatus(null)).toBe(false);
  });
});
