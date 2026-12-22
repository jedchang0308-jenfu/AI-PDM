import { pdmPermissionFetch } from "@/lib/pdm-permission-client";
import { workbenchEditHeaders, type WorkbenchEditKind, type WorkbenchEditProof, type WorkbenchEditStatus } from "@/lib/workbench-edit-contract";

type ServerStatus = WorkbenchEditStatus & { editable?: boolean; rowVersion?: number };
export type WorkbenchEditClientState = {
  phase: "checking" | "viewing" | "acquiring" | "editing" | "lost";
  status: ServerStatus | null; error: string;
  acquisition: number;
};
export const initialWorkbenchEditState: WorkbenchEditClientState = { phase: "checking", status: null, error: "", acquisition: 0 };
type LeaseFetch = (url: string, init: RequestInit) => Promise<Response>;

/** One page owns one lease token. Lost connections never silently reacquire.
 * Content and conflict reconciliation belong to each domain editor. */
export class WorkbenchEditClient {
  private state: WorkbenchEditClientState = initialWorkbenchEditState;
  private proof: WorkbenchEditProof | null = null;
  private disposed = false;
  private disconnects = 0;
  private pending: Promise<boolean> | null = null;
  private readonly listeners = new Set<(value: WorkbenchEditClientState) => void>();
  private readonly endpoint: string;
  constructor(kind: WorkbenchEditKind, workId: string,
    private readonly fetcher: LeaseFetch = (url, init) => pdmPermissionFetch(url, init, { businessMutation: false })) {
    this.endpoint = `/api/pdm/edit-sessions/${kind}/${encodeURIComponent(workId)}`;
  }
  snapshot = () => this.state;
  subscribe = (listener: (value: WorkbenchEditClientState) => void) => {
    this.listeners.add(listener); return () => { this.listeners.delete(listener); };
  };
  private publish(value: WorkbenchEditClientState) {
    if (this.disposed) return;
    this.state = value; this.listeners.forEach(listener => listener(value));
  }
  headers() { return this.state.phase === "editing" ? workbenchEditHeaders(this.proof) : {}; }
  lose(message = "連線已中斷，輸入已保留。請重新取得編輯權。") {
    this.disconnects++;
    this.publish({ ...this.state, phase: "lost", error: message });
  }
  private async request(method: string, proof = this.proof, token?: string) {
    const response = await this.fetcher(this.endpoint, { method, cache: "no-store", credentials: "same-origin",
      headers: { ...workbenchEditHeaders(proof), ...(token ? { "x-pdm-edit-token": token } : {}) },
      signal: AbortSignal.timeout(10_000), ...(method === "DELETE" ? { keepalive: true } : {}) });
    const result = await response.json().catch(() => null) as { data?: ServerStatus; error?: string | { message?: string } };
    if (!result) throw new Error("無法確認編輯權，請保留此頁並稍後重試。");
    if (!response.ok || !result.data) {
      if (result.error === "feature_not_open_in_production_slice") throw new Error("此環境尚未開放編輯，請聯絡系統管理員。");
      if (result.error === "permission_not_granted" || result.error === "permission_explicit_deny" ||
          result.error === "entitlement_scope_mismatch") throw new Error("目前帳號沒有此工作的操作權限，請確認角色與授權範圍。");
      throw new Error((typeof result.error === "object" && result.error?.message) || "無法確認編輯權，請稍後重試");
    }
    return result.data;
  }
  private run(operation: () => Promise<boolean>) {
    const pending = operation().finally(() => { if (this.pending === pending) this.pending = null; });
    this.pending = pending; return pending;
  }
  private async releaseProof(proof: WorkbenchEditProof) {
    try { await this.request("DELETE", proof); return true; } catch { return false; }
  }
  poll(): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);
    if (this.pending) return this.pending;
    return this.run(async () => {
      const disconnects = this.disconnects;
      const editing = this.state.phase === "editing";
      try {
        const status = await this.request(editing ? "PATCH" : "GET");
        if (this.disposed || disconnects !== this.disconnects) return false;
        const merged = { ...this.state.status, ...status };
        this.publish({ ...this.state, status: merged, phase: editing && status.owned ? "editing" : this.state.phase === "lost" ? "lost" : "viewing", error: this.state.phase === "lost" ? this.state.error : "" });
        if (editing && !status.owned) this.lose("編輯權已失效，輸入已保留。請重新取得編輯權。");
        return true;
      } catch (error) { this.lose(error instanceof Error ? error.message : "無法確認編輯權"); return false; }
    });
  }
  async acquire(): Promise<boolean> {
    const disconnects = this.disconnects;
    while (this.pending) await this.pending;
    if (this.disposed || disconnects !== this.disconnects) return false;
    return this.run(async () => {
      this.publish({ ...this.state, phase: "acquiring", error: "" });
      const token = this.proof?.token ?? crypto.randomUUID().replaceAll("-", "");
      try {
        const status = await this.request("POST", null, token);
        if (this.disposed) {
          if (status.owned) await this.releaseProof({ token, generation: status.generation });
          return false;
        }
        this.proof = status.owned ? { token, generation: status.generation } : null;
        // A late grant can still be released, but cannot re-enable a disconnected page.
        if (disconnects !== this.disconnects) return false;
        this.publish({ phase: status.owned ? "editing" : "viewing", status: { ...this.state.status, ...status }, error: "",
          acquisition: this.state.acquisition + (status.owned ? 1 : 0) });
        return status.owned;
      } catch (error) { this.lose(error instanceof Error ? error.message : "無法取得編輯權"); return false; }
    });
  }
  async release(): Promise<boolean> {
    while (this.pending) await this.pending;
    if (!this.proof) return true;
    const proof = this.proof;
    return this.run(async () => {
      if (!await this.releaseProof(proof)) return false;
      this.proof = null;
      this.publish({ ...this.state, phase: "viewing", error: "", status: this.state.status ? { ...this.state.status, owned: false, editor: null, expiresAt: null } : null });
      return true;
    });
  }
  dispose() {
    this.disposed = true; this.listeners.clear();
    // A late successful acquire is released by acquire() itself. Existing
    // proofs are released after any heartbeat already in flight completes.
    void (this.pending ?? Promise.resolve()).then(() => this.release()).catch(() => {});
  }
}
