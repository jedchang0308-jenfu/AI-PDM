let pausedUntil = 0;
export function writesPaused() { return Date.now() < pausedUntil; }

export async function serviceMode(response: Response, now = Date.now()) {
  if (response.status === 404) return "legacy";
  const mime = response.headers.get("content-type")?.split(";")[0];
  if (response.status === 503 && mime === "text/plain" && await response.text() === "AI-PDM 維護中，請稍後再試。") return "maintenance";
  if (mime !== "application/json") return "unknown";
  const data = await response.json().catch(() => null);
  if (data?.version !== 1 || !["all","writes"].includes(data.scope) || !data.eventId ||
    !(Date.parse(data.updatedAt) <= now && now < Date.parse(data.expiresAt))) return "unknown";
  if (response.status === 200 && data.state === "scheduled" && Date.parse(data.startsAt) > now)
    return {startsAt:Date.parse(data.startsAt), expiresAt:Date.parse(data.expiresAt),scope:data.scope};
  if (response.status === 503 && data.state === "maintenance" && data.code === "SERVICE_MAINTENANCE") return "maintenance";
  if (response.status === 200 && data.state === "ready") return "ready";
  return "unknown";
}

export function observeService(show: (message: string) => void) {
  let active = true, running = false, interrupted = false, failures = 0;
  let timer: ReturnType<typeof setTimeout>, clearNotice: ReturnType<typeof setTimeout>;
  let controller: AbortController | undefined;
  async function check() {
    if (!active || document.hidden || running) return;
    running = true;
    clearTimeout(timer);
    controller = new AbortController();
    const timeout = setTimeout(() => controller?.abort(), 5000);
    let delay = 60_000, serverDelay = false;
    try {
      const response = await fetch("/api/service-status", { cache: "no-store", credentials: "omit", signal: controller.signal });
      const mode = await serviceMode(response);
      if (!active) return;
      const retry = Number(response.headers.get("retry-after"));
      if (Number.isSafeInteger(retry) && retry > 0) { delay = Math.min(2_147_483_647, retry * 1000); serverDelay = true; }
      if (mode === "unknown") throw new Error();
      failures = 0;
      clearTimeout(clearNotice);
      if (typeof mode === "object") {
        pausedUntil = 0;
        const time = new Date(mode.startsAt).toLocaleTimeString("zh-TW",{hour:"2-digit",minute:"2-digit",hour12:false});
        show("AI-PDM 預計於 " + time + (mode.scope === "writes" ? " 暫停儲存" : " 更新") + "，請先儲存目前工作。");
        delay = Math.min(delay, 15_000, Math.max(1000,mode.expiresAt-Date.now()));
        clearNotice = setTimeout(() => show(""), Math.max(0,mode.expiresAt-Date.now()));
      } else if (mode === "maintenance") {
        pausedUntil = Date.now() + 90_000;
        interrupted = true;
        show("系統更新中，目前暫停儲存。未儲存內容請保留在此頁。");
      } else {
        pausedUntil = 0;
        show(interrupted && mode === "ready" ? "系統已恢復連線，請核對待確認的儲存結果。" : "");
        interrupted = false;
        clearNotice = setTimeout(() => show(""), 5000);
      }
    } catch {
      if (!active) return;
      if (interrupted || !navigator.onLine) show("目前無法確認系統狀態，請保留此頁面。");
      if (!serverDelay) delay = Math.min(60_000, 4000 * 2 ** failures++ + Math.random() * 1000);
    } finally {
      clearTimeout(timeout);
      running = false;
      if (active && !document.hidden) timer = setTimeout(check, delay);
    }
  }
  const events = ["online", "pageshow", "pdm-service-check"];
  events.forEach(name => window.addEventListener(name, check));
  document.addEventListener("visibilitychange", check);
  void check();
  return () => {
    active = false;
    controller?.abort();
    clearTimeout(timer); clearTimeout(clearNotice);
    events.forEach(name => window.removeEventListener(name, check));
    document.removeEventListener("visibilitychange", check);
  };
}
