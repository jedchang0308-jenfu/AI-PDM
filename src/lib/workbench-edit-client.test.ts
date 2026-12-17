import { describe, expect, it, vi } from "vitest";
import { WorkbenchEditClient } from "@/lib/workbench-edit-client";

const data = (patch = {}) => ({ editor: null, owned: false, generation: 0, expiresAt: null, editable: true, rowVersion: 1, ...patch });
const response = (value: unknown, status = 200) => new Response(JSON.stringify({ data: value }), { status });
describe("shared editor lease client", () => {
  it.each([
    ["feature_not_open_in_production_slice", "此環境尚未開放編輯"],
    ["permission_not_granted", "目前帳號沒有此工作的操作權限"],
    ["entitlement_scope_mismatch", "授權範圍"],
    [{ message: "其他使用者正在編輯" }, "其他使用者正在編輯"]
  ] as const)("explains a rejected lease without granting edit access %j", async (error, message) => {
    const client = new WorkbenchEditClient("drawing", "work", async () =>
      Response.json({ error }, { status: typeof error === "string" ? 403 : 409 }));
    expect(await client.acquire()).toBe(false);
    expect(client.snapshot().error).toContain(message);
    expect(client.headers()).toEqual({});
  });
  it("polls read-only viewers without acquiring or writing", async () => {
    const fetcher = vi.fn().mockImplementation(async () => response(data())); const client = new WorkbenchEditClient("bom", "draft", fetcher);
    await client.poll(); await client.poll();
    expect(fetcher.mock.calls.map(call => call[1].method)).toEqual(["GET", "GET"]);
    expect(client.snapshot().phase).toBe("viewing"); expect(client.headers()).toEqual({}); client.dispose();
  });
  it("binds a per-page token to the generation and renews without reacquiring", async () => {
    const fetcher = vi.fn().mockImplementation(async () => response(data({ owned: true, generation: 4 })));
    const client = new WorkbenchEditClient("drawing", "work", fetcher);
    expect(await client.acquire()).toBe(true);
    const headers = client.headers(); expect(headers["x-pdm-edit-token"]).toMatch(/^[a-f0-9]{32}$/u);
    expect(headers["x-pdm-edit-generation"]).toBe("4");
    await client.poll(); expect(fetcher.mock.calls[1][1].method).toBe("PATCH");
    expect(fetcher.mock.calls[1][1].headers).toEqual(headers);
    expect(await client.release()).toBe(true); expect(client.snapshot().phase).toBe("viewing"); client.dispose();
  });
  it("retains lost state after reconnection until the user explicitly resumes", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response(data({ owned: true, generation: 1 })))
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(response(data({ owned: true, generation: 1 })))
      .mockResolvedValueOnce(response(data({ owned: true, generation: 3, rowVersion: 8 })))
      .mockResolvedValue(response(data()));
    const client = new WorkbenchEditClient("part", "work", fetcher);
    await client.acquire(); const originalToken = client.headers()["x-pdm-edit-token"];
    await client.poll(); expect(client.snapshot().phase).toBe("lost"); expect(client.headers()).toEqual({});
    await client.poll(); expect(client.snapshot().phase).toBe("lost");
    expect(fetcher.mock.calls.map(call => call[1].method)).toEqual(["POST", "PATCH", "GET"]);
    await client.acquire(); expect(client.snapshot().phase).toBe("editing");
    expect(client.snapshot().status?.rowVersion).toBe(8); expect(client.headers()["x-pdm-edit-generation"]).toBe("3");
    expect(client.headers()["x-pdm-edit-token"]).toBe(originalToken); await client.release(); client.dispose();
  });
  it.each(["view", "renew", "acquire"] as const)("keeps an explicit disconnect authoritative over a late %s response", async action => {
    let resolve!: (response: Response) => void;
    const fetcher = vi.fn();
    const client = new WorkbenchEditClient("drawing", "work", fetcher);
    if (action === "renew") {
      fetcher.mockResolvedValueOnce(response(data({owned:true,generation:2})));
      await client.acquire();
    }
    fetcher.mockReturnValueOnce(new Promise<Response>(done => { resolve = done; }));
    const waiting = action === "acquire" ? client.acquire() : client.poll();
    client.lose("連線已中斷");
    resolve(response(data({owned:action !== "view",generation:2})));
    expect(await waiting).toBe(false);
    expect(client.snapshot()).toMatchObject({phase:"lost",error:"連線已中斷"});
    expect(client.headers()).toEqual({});
    fetcher.mockResolvedValue(response(data()));
    await client.release();
    client.dispose();
  });
  it("does not take a successor lock when another editor is already holding it", async () => {
    const client = new WorkbenchEditClient("bom", "work", vi.fn().mockResolvedValue(response(data({ editor: { id: "other", name: "乙" }, generation: 2 }))));
    expect(await client.acquire()).toBe(false); expect(client.snapshot().status?.editor?.name).toBe("乙");
    expect(client.headers()).toEqual({}); client.dispose();
  });
  it("serializes release with heartbeats and explicit reacquisition", async () => {
    let finish!: (result: Response) => void;
    const fetcher = vi.fn()
      .mockResolvedValueOnce(response(data({owned:true,generation:3})))
      .mockReturnValueOnce(new Promise<Response>(done => { finish = done; }))
      .mockResolvedValueOnce(response(data({owned:true,generation:4})));
    const client = new WorkbenchEditClient("part", "work", fetcher);
    await client.acquire();
    const leaving = client.release(), tick = client.poll(), editAgain = client.acquire();
    const methods = () => fetcher.mock.calls.map(call => call[1].method);
    expect(methods()).toEqual(["POST","DELETE"]);
    finish(response(data()));
    await Promise.all([leaving, tick, editAgain]);
    expect(methods()).toEqual(["POST","DELETE","POST"]);
    expect(client.headers()["x-pdm-edit-generation"]).toBe("4");
    fetcher.mockResolvedValue(response(data())); client.dispose();
  });
  it("releases a late successful acquire after its page was closed", async () => {
    let resolve!: (value: Response) => void;
    const pending = new Promise<Response>(done => { resolve = done; });
    const fetcher = vi.fn().mockReturnValueOnce(pending).mockResolvedValue(response(data()));
    const client = new WorkbenchEditClient("bom", "closed", fetcher), acquisition = client.acquire();
    client.dispose(); resolve(response(data({ owned: true, generation: 7 }))); await acquisition;
    expect(fetcher.mock.calls.map(call => call[1].method)).toEqual(["POST", "DELETE"]);
    const token = (fetcher.mock.calls[0][1].headers as Record<string, string>)["x-pdm-edit-token"];
    expect(fetcher.mock.calls[1][1].headers).toEqual({ "x-pdm-edit-token": token, "x-pdm-edit-generation": "7" });
  });
});
