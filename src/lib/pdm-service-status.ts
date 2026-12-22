import { watchPdmReturn } from "./pdm-page-lifecycle";

let paused = false;
const subscribers = new Set<() => void>();
export function subscribeWritesPaused(listener: () => void) {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}
function setPaused(value: boolean) {
  if (value === paused) return;
  paused = value;
  subscribers.forEach(listener => listener());
}

// The protected application shell owns identity and feature verification.
// Anonymous holding pages never send credentials to the availability probe.
type Verify = (signal: AbortSignal, readOnly: boolean) => Promise<boolean>;
let verify: Verify | undefined;
export function registerPdmRecovery(check: Verify) {
  verify = check;
  return () => { if (verify === check) verify = undefined; };
}

export async function reportPdmOutage(response: Response, signal?: AbortSignal | null) {
  if (response.status !== 503 || typeof window === "undefined") return;
  const mime = response.headers.get("content-type")?.split(";")[0];
  let maintenance = false, identityUnknown = false;
  try {
    if (mime === "text/plain") maintenance = await serviceMode(response.clone()) === "maintenance";
    if (mime === "application/json") {
      const code = (await response.clone().json())?.code;
      maintenance = code === "SERVICE_MAINTENANCE";
      identityUnknown = code === "principal_dependency_unavailable" || code === "principal_authorization_unavailable";
    }
  } catch { /* Unknown outage, never infer a confirmed maintenance window. */ }
  if (signal?.aborted) return;
  if (identityUnknown) return "identity";
  if (maintenance) {
    setPaused(true);
    window.dispatchEvent(new Event("pdm-service-maintenance"));
    return "maintenance";
  } else if (!paused) window.dispatchEvent(new Event("pdm-service-check"));
}

export function writesPaused() { return paused; }

// Pre-v1 PDM served either the complete app or the holding server. A 404
// alone proves neither. Verify its database and exact anonymous business guard.
async function legacyReady(options: RequestInit) {
  const ready = await fetch("/api/health/ready", options);
  if (ready.status !== 200 || ready.headers.get("content-type")?.split(";")[0] !== "application/json" ||
      (await ready.json())?.status !== "ready") return false;
  options.signal?.throwIfAborted();
  const guard = await fetch("/api/numbering/permissions", options);
  return guard.status === 401 && guard.headers.get("content-type")?.split(";")[0] === "application/json" &&
    (await guard.json())?.code === "auth_session_invalid";
}

export async function serviceMode(response: Response, now = Date.now()) {
  if (response.status === 404) return "legacy";
  const mime = response.headers.get("content-type")?.split(";")[0];
  if (response.status === 503 && mime === "text/plain" && await response.text() === "AI-PDM 維護中，請稍後再試。") return "maintenance";
  if (mime !== "application/json") return "unknown";
  const data = await response.json().catch(() => null);
  const updatedAt = Date.parse(data?.updatedAt), expiresAt = Date.parse(data?.expiresAt);
  if (data?.version !== 1 || !["all","writes"].includes(data.scope) || typeof data.eventId !== "string" || !data.eventId.trim() ||
    !(updatedAt <= now + 2000 && updatedAt < expiresAt && expiresAt > now)) return "unknown";
  if (response.status === 200 && data.state === "scheduled" && Date.parse(data.startsAt) > now)
    return { eventId: data.eventId, startsAt: Date.parse(data.startsAt), expiresAt, scope: data.scope };
  if (response.status === 503 && data.state === "maintenance" && data.code === "SERVICE_MAINTENANCE") return "maintenance";
  if (response.status === 200 && data.state === "degraded" && data.scope === "writes") return "readOnly";
  if (response.status === 200 && data.state === "ready" && data.scope === "all") return "ready";
  return "unknown";
}

export function observeService(show: (message: string, scheduleKey?: string) => void) {
  let interrupted = paused, failures = 0;
  let timer: ReturnType<typeof setTimeout>, clearNotice: ReturnType<typeof setTimeout>;
  let controller: AbortController | undefined;
  async function check() {
    if (document.hidden || controller) return;
    clearTimeout(timer);
    const request = new AbortController();
    controller = request;
    const timeout = setTimeout(() => request.abort(), 5000);
    let delay = 60_000, serverDelay = false;
    try {
      const options: RequestInit = { cache: "no-store", credentials: "omit", redirect: "error", signal: controller.signal };
      const response = await fetch("/api/service-status", options);
      const proof = paused && response.status === 200 ? response.clone() : undefined;
      const mode = await serviceMode(response);
      if (controller !== request) return;
      const retry = Number(response.headers.get("retry-after"));
      if (Number.isSafeInteger(retry) && retry > 0) { delay = Math.min(2_147_483_647, retry * 1000); serverDelay = true; }
      if (mode === "unknown" || (mode === "legacy" && paused && !await legacyReady(options))) throw new Error();
      if (controller !== request) return;
      request.signal.throwIfAborted();
      if (paused && (mode === "ready" || mode === "legacy" || mode === "readOnly")) {
        const verifyCurrent = verify;
        if (verifyCurrent && !await verifyCurrent(request.signal, mode === "readOnly")) throw new Error();
        if (proof && await serviceMode(proof) !== mode) throw new Error();
        if (controller !== request || verifyCurrent !== verify) return;
        request.signal.throwIfAborted();
      }
      failures = 0;
      clearTimeout(clearNotice);
      if (typeof mode === "object") {
        if (paused) throw new Error();
        const time = new Date(mode.startsAt).toLocaleTimeString("zh-TW",{hour:"2-digit",minute:"2-digit",hour12:false});
        show("AI-PDM 預計於 " + time + (mode.scope === "writes" ? " 暫停儲存" : " 更新") + "，請先儲存目前工作。",
          JSON.stringify([mode.eventId, mode.startsAt, mode.scope]));
        delay = Math.min(delay, 15_000, Math.max(1000,mode.expiresAt-Date.now()));
        clearNotice = setTimeout(() => show(""), Math.max(0,mode.expiresAt-Date.now()));
      } else if (mode === "maintenance" || mode === "readOnly") {
        setPaused(true);
        interrupted = true;
        show(mode === "readOnly" ? "目前僅供查閱，暫停儲存。請保留此頁面。" : "系統更新中，目前暫停儲存。未儲存內容請保留在此頁。");
      } else {
        setPaused(false);
        show(interrupted ? "系統已恢復連線，請核對待確認的儲存結果。" : "");
        interrupted = false;
        clearNotice = setTimeout(() => show(""), 5000);
      }
    } catch {
      if (controller !== request) return;
      if (interrupted) show("暫停儲存，尚未確認服務恢復。請保留此頁面。");
      else if (!navigator.onLine) show("目前無法確認系統狀態，請保留此頁面。");
      if (!serverDelay) delay = Math.min(60_000, 4000 * 2 ** failures++ + Math.random() * 1000);
    } finally {
      clearTimeout(timeout);
      if (controller === request) {
        controller = undefined;
        if (!document.hidden) timer = setTimeout(check, delay);
      }
    }
  }
  const suspend = () => {
    clearTimeout(timer);
    controller?.abort();
    controller = undefined;
  };
  const onMaintenance = () => {
    suspend();
    interrupted = true;
    clearTimeout(clearNotice);
    show("系統更新中，目前暫停儲存。未儲存內容請保留在此頁。");
    if (!document.hidden) timer = setTimeout(check, 60_000);
  };
  window.addEventListener("pdm-service-maintenance", onMaintenance);
  const stop = watchPdmReturn(suspend, check);
  window.addEventListener("pdm-service-check", check);
  void check();
  return () => {
    window.removeEventListener("pdm-service-maintenance", onMaintenance);
    stop();
    suspend();
    clearTimeout(clearNotice);
    window.removeEventListener("pdm-service-check", check);
  };
}
