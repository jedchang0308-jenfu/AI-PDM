import { afterEach, expect, it, vi } from "vitest";
import { isLinkedPortal, watchSignedOut } from "./platformLogout";

afterEach(() => vi.unstubAllGlobals());

it.each([
  ["http://localhost:1020", "http://localhost:1000/login"],
  ["https://ai-pdm-prod-9536592944.asia-east1.run.app", "https://jenfu-platform-prod-9536592944.asia-east1.run.app/login"],
  ["http://localhost:1021", null],
  ["https://other.example", null],
])("routes confirmed logout only to the paired portal for %s", async (origin, expected) => {
  const replace = vi.fn(), listen = vi.fn(), fetch = vi.fn();
  vi.stubGlobal("window", { location: { origin, replace }, addEventListener: listen, removeEventListener: vi.fn(), setInterval: vi.fn(), clearInterval: vi.fn() });
  vi.stubGlobal("document", { hidden: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal("fetch", fetch);
  expect(isLinkedPortal()).toBe(Boolean(expected));
  const stop = watchSignedOut("/api/auth/me");
  if (expected) {
    const verify = listen.mock.calls[0][1];
    fetch.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ status: 403 }).mockResolvedValueOnce({ status: 401 });
    await verify();
    await verify();
    expect(replace).not.toHaveBeenCalled();
    await verify();
    expect(replace).toHaveBeenCalledWith(expected);
  } else expect(listen).not.toHaveBeenCalled();
  stop();
});
