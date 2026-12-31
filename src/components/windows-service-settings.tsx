"use client";

import { installerPairing } from "@/lib/pdm-login-return";
import { invalidatePdmPermissions } from "@/lib/pdm-permission-client";
import { useCallback, useEffect, useState } from "react";
import { Download, Link2, RefreshCw, ShieldOff } from "lucide-react";
import { LoadingIndicator } from "@/components/loading-indicator";

type Device = {
  id: string;
  name: string;
  serviceVersion: string;
  status: "active" | "revoked";
  connection: "online" | "offline" | "revoked";
  capabilities: Array<{ code: string; status: "ready" | "blocked" | "degraded"; readerVersion: string | null }>;
  lastSeenAt: string | null;
  rowVersion: number;
  ownedByCurrentUser: boolean;
  isCompanyParser?: boolean;
  companyDispatchEnabled?: boolean;
  companyCheckCanEnable?: boolean;
  companyCheck?: "pending" | "expired" | "ready" | "missing_component" | "key_unavailable" | "native_probe_failed" | null;
  companyCheckEvidence?: {
    checkId: string; checkedAt: string; serviceVersion: string; keyVersion: number | null;
    capabilities: Array<{ code: string; fixture: string; status: "ready" | "blocked"; issueCode: string | null;
      readerVersion: string; sourceSha256?: string; output?: { width: number; height: number } }>;
  } | null;
};

type Pairing = { port: number; state: string } | null;
type PageState = "signin" | "loading" | "ready" | "forbidden" | "error";
const capabilityLabels: Record<string, string> = {
  solidworks_3d_preview_png: "3D 預覽",
  solidworks_2d_preview_png: "2D 預覽",
  solidworks_document_manager: "原生屬性",
  solidworks_assembly_analysis: "組立分析"
};

const companyCheckMessage: Record<NonNullable<Device["companyCheck"]>, string> = {
  pending: "預檢執行中，完成後會自動更新。",
  expired: "預檢逾時。請確認圖檔處理器版本及連線，再執行一次。",
  ready: "處理功能檢查通過。",
  missing_component: "缺少解析元件。請在主機重新安裝目前版本後再執行預檢。",
  key_unavailable: "無法取得 Document Manager 金鑰。請在系統設定確認已啟用有效金鑰。",
  native_probe_failed: "Document Manager 無法啟動。請檢查相容元件與授權，並到事件檢視器確認有無執行封鎖。"
};

const companyCheckIssueMessage: Record<string, string> = {
  required_component_missing: "缺少必要解析元件，請更新安裝程式。",
  not_run: "此項尚未執行。",
  key_unavailable: "目前無法取得 Document Manager 金鑰。",
  fixture_missing: "缺少指定的本機驗收檔案。",
  fixture_invalid: "驗收檔案格式或大小不符合要求。",
  attribute_unavailable: "無法從樣本讀到至少一個非空原生自訂屬性。",
  native_png_export_failed: "未能由本機圖檔輸出有效 PNG。",
  assembly_fixture_missing: "缺少組立主檔或必要零件樣本。",
  assembly_fixture_invalid: "組立樣本包含不支援檔案或連結。",
  assembly_analysis_not_complete: "組立樣本未能完成參照與 BOM 分析。",
  native_probe_failed: "Document Manager 原生元件啟動失敗。"
};

const companyCheckCapabilityLabels: Record<string, string> = {
  solidworks_3d_preview_png: "3D 原生 PNG",
  solidworks_2d_preview_png: "2D 原生 PNG",
  solidworks_document_manager: "原生屬性讀取",
  solidworks_assembly_analysis: "組立參照與 BOM 分析"
};

function companyCheckReady(device: Device) {
  return device.companyCheck === "ready" && device.companyCheckEvidence?.capabilities.length === 4 &&
    device.companyCheckCanEnable === true &&
    device.companyCheckEvidence.capabilities.every(capability => capability.status === "ready");
}

function toBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function formatTime(value: string | null) {
  if (!value) return "尚未連線";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("zh-TW", { hour12: false });
}

function errorMessage(body: { error?: string; code?: string } | null, fallback: string) {
  const code = body?.error ?? body?.code;
  const known: Record<string, string> = {
    INSTALLER_UNAVAILABLE: "目前版本的安裝程式尚未就緒。",
    WINDOWS_SERVICE_VERSION_CONFLICT: "電腦狀態已更新，請重新整理後再試。",
    WINDOWS_SERVICE_DEVICE_FORBIDDEN: "你只能解除連結自己的電腦。",
    WINDOWS_SERVICE_DEVICE_CONFLICT: "公司已設定共用電腦。請由管理員確認原主機狀態後再連結。",
    WINDOWS_SERVICE_COMPANY_PARSER_OFFLINE: "公司共用電腦已離線，請確認連線後再試。",
    WINDOWS_SERVICE_COMPANY_PARSER_CHECK_REQUIRED: "請在目前執行中的主機完成預檢後再啟用。",
    WINDOWS_SERVICE_COMPANY_PARSER_KEY_UNAVAILABLE: "目前沒有可用的金鑰，或預檢後金鑰已更新。請確認金鑰後重新檢查處理功能。",
    WINDOWS_SERVICE_COMPANY_PARSER_FORBIDDEN: "需要圖檔處理器管理權限。"
  };
  return code ? known[code] ?? fallback : fallback;
}

function pairingFromLocation(): { pairing: Pairing; invalid: boolean } {
  if (typeof window === "undefined") return { pairing: null, invalid: false };
  const query = new URLSearchParams(window.location.search);
  if (query.get("pair") !== "1") return { pairing: null, invalid: false };
  const pairing = installerPairing(query);
  return { pairing, invalid: !pairing };
}

export function WindowsServiceSettings() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [state, setState] = useState<PageState>("loading");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [pairing, setPairing] = useState<Pairing>(null);
  const [pairingInvalid, setPairingInvalid] = useState(false);
  const [canManageAll, setCanManageAll] = useState(false);

  const [shared, setShared] = useState(false);
  const [companyUse, setCompanyUse] = useState(false);
  const [downloading, setDownloading] = useState(false);

  async function downloadInstaller() {
    setDownloading(true);
    setMessage(null);
    try {
      const response = await fetch("/api/settings/windows-service/installer", { cache: "no-store" });
      if (response.status === 401) { setState("signin"); return; }
      if (response.status === 403) { setState("forbidden"); return; }
      const name = response.headers.get("content-disposition")?.match(/filename="(AI-PDM-Windows-Setup-[\w.-]+\.exe)"/)?.[1];
      if (!response.ok || !name) throw new Error();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch {
      setMessage({ type: "error", text: "目前無法下載圖檔處理器，請稍後再試或聯絡管理員。" });
    } finally { setDownloading(false); }
  }

  const loadDevices = useCallback(async (quiet = false) => {
    if (!quiet) setState("loading");
    try {
      const response = await fetch("/api/settings/windows-service/devices", { cache: "no-store" });
      const body = await response.json().catch(() => null) as {
        sharedEnabled?: boolean; devices?: Device[]; canManageAll?: boolean; error?: string; code?: string;
      } | null;
      if (response.status === 401) {
        setDevices([]);
        setCanManageAll(false);
        setState("signin");
        invalidatePdmPermissions("verify");
        return;
      }
      if (response.status === 403) { setState("forbidden"); return; }
      if (!response.ok || !Array.isArray(body?.devices)) throw new Error(errorMessage(body, "處理電腦清單讀取失敗。"));
      setShared(body.sharedEnabled === true);
      setDevices(body.devices);
      setCanManageAll(body.canManageAll === true);
      setState("ready");
    } catch (error) {
      if (quiet) return;
      setMessage({ type: "error", text: error instanceof Error ? error.message : "處理電腦清單讀取失敗。" });
      setState("error");
    }
  }, []);

  useEffect(() => {
    const result = pairingFromLocation();
    setPairing(result.pairing);
    setPairingInvalid(result.invalid);
    void loadDevices();
  }, [loadDevices]);

  const hasActiveCompanyParser = devices.some(device => device.isCompanyParser && device.status === "active");
  const checkPending = devices.some(device => device.companyCheck === "pending");
  useEffect(() => {
    if (!checkPending) return;
    const timer = window.setInterval(() => { if (!document.hidden) void loadDevices(true); }, 5_000);
    return () => window.clearInterval(timer);
  }, [checkPending, loadDevices]);

  async function linkComputer(isCompanyParser = false) {
    if (!pairing) return;
    setBusy(true);
    setMessage(null);
    try {
      const code = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
      const requestId = crypto.randomUUID();
      const response = await fetch("/api/settings/windows-service/enrollments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ requestId, codeHash: await sha256(code), ...(isCompanyParser ? { isCompanyParser: true } : {}) })
      });
      const body = await response.json().catch(() => null) as {
        id?: string; expiresAt?: string; error?: string; code?: string;
      } | null;
      if (!response.ok || !body?.id || !body.expiresAt) {
        throw new Error(errorMessage(body, "無法建立安全連結。"));
      }
      const callback = new URL(`http://127.0.0.1:${pairing.port}/`);
      callback.searchParams.set("state", pairing.state);
      callback.searchParams.set("enrollmentId", body.id);
      callback.searchParams.set("code", code);
      window.location.assign(callback.toString());
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "無法連結這台電腦。" });
      setBusy(false);
    }
  }

  async function configureCompanyParser(device: Device, action: "promote" | "check" | "enable" | "pause") {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/settings/windows-service/devices", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ deviceId: device.id, action })
      });
      if (!response.ok) throw new Error(errorMessage(await response.json().catch(() => null), "公司共用電腦設定未完成。"));
      if (action === "promote") setMessage({ type: "success", text: `${device.name} 已設為公司共用電腦。請在主機在線時檢查處理功能。` });
      await loadDevices(action !== "promote");
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "公司共用電腦設定未完成。" });
    } finally { setBusy(false); }
  }

  async function revoke(device: Device) {
    if (!window.confirm(`確定解除連結「${device.name}」？解除後這台電腦會立即停止取得工作。`)) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/settings/windows-service/devices/${encodeURIComponent(device.id)}/revoke`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ expectedRowVersion: device.rowVersion })
      });
      const body = await response.json().catch(() => null) as { error?: string; code?: string } | null;
      if (!response.ok) throw new Error(errorMessage(body, "解除連結失敗。"));
      setMessage({ type: "success", text: `已解除連結「${device.name}」。` });
      await loadDevices();
    } catch (error) {
      setMessage({ type: "error", text: error instanceof Error ? error.message : "解除連結失敗。" });
    } finally { setBusy(false); }
  }

  return (
    <div className="windows-service-page">
      <header className="page-header windows-service-heading">
        <div>
          <h1>圖檔處理器</h1>
          {!pairing && <p>產生 SOLIDWORKS 預覽圖、讀取圖檔屬性，並分析組立結構與零件清單。</p>}
          {!pairing && !pairingInvalid && state === "ready" && <>
            {shared && <p>公司已啟用共用處理。您可以直接上傳圖檔，無須另外安裝。</p>}
            <details key={String(shared)} open={!shared && !devices.some(device => device.status === "active")}>
              <summary>{shared && !canManageAll ? "設定個人電腦" : "新增或更新處理電腦"}</summary>
              <p>請在負責處理圖檔的 Windows 電腦上安裝。共用電腦需保持開機並連上網路。</p>
              <button className="primary-button" disabled={downloading} onClick={downloadInstaller}>
                <Download size={17} aria-hidden="true" />{downloading ? "正在下載…" : "下載圖檔處理器"}
              </button>
              <details><summary>Windows 64 位元安裝需求</summary>
                <p>需有電腦管理員權限、可連線至 AI-PDM，並已安裝合法授權且相容的 SOLIDWORKS Document Manager x64。</p>
              </details>
              <details><summary>已安裝？查看連結方式</summary>
                <p>從開始功能表開啟「AI-PDM → 圖檔處理器設定」，使用公司 Google 帳號登入後按「確認連結」。舊版捷徑名稱為「解析服務設定」。</p>
              </details>
            </details>
          </>}
        </div>
      </header>

      {state === "signin" && <section className="panel" role="alert">
        請先確認登入身分。
        <a href={`/api/auth/jenfu-sso/start?returnTo=${encodeURIComponent("/settings/windows-service" +
          (pairing ? `?pair=1&port=${pairing.port}&state=${pairing.state}` : ""))}`}>重新登入</a>
      </section>}
      {state === "forbidden" ? <section className="panel" role="alert">你的 AI-PDM 帳號目前無法使用此功能。</section> : null}
      {message ? <div className={`windows-service-message is-${message.type}`} role={message.type === "error" ? "alert" : "status"}>{message.text}</div> : null}

      {pairingInvalid ? <section className="panel" role="alert">
        <h2>連結請求無效</h2><p>請回到「AI-PDM 圖檔處理器」視窗，按「重新檢查／連結」。</p>
      </section> : null}

      {pairing ? <section className="panel windows-service-enrollment-panel">
        <div>
          <h2>連結這台電腦</h2>
          {canManageAll && !hasActiveCompanyParser && <fieldset>
            <legend>這台電腦的用途</legend>
            <label><input type="radio" name="usage" checked={!companyUse} onChange={() => setCompanyUse(false)} />個人使用</label>
            <label><input type="radio" name="usage" checked={companyUse} onChange={() => setCompanyUse(true)} />公司共用</label>
          </fieldset>}
          <p>{companyUse ? "連結後，請先檢查處理功能，再啟用共用處理。" : "連結後，這台電腦可以處理您提交的圖檔。"}</p>
        </div>
        <button className="primary-button" type="button" disabled={busy || state !== "ready"}
          onClick={() => void linkComputer(companyUse && canManageAll && !hasActiveCompanyParser)}>
          {busy ? <LoadingIndicator>正在連結…</LoadingIndicator> : <><Link2 size={17} aria-hidden="true" />確認連結</>}
        </button>
      </section> : null}

      {!pairing && state === "ready" && canManageAll ? <section className="panel windows-service-device-panel">
        <h2>公司共用電腦</h2>
        {devices.some(device => device.isCompanyParser && (device.status === "active" || device.companyDispatchEnabled))
          ? devices.filter(device => device.isCompanyParser && (device.status === "active" || device.companyDispatchEnabled)).map(device => (
            <div key={device.id}>
              <p><strong>{device.name}</strong> · {device.companyDispatchEnabled ? "共用處理已啟用" : "共用處理未啟用"} · {
                device.connection === "online" ? "在線" : device.connection === "revoked" ? "已解除連結" : "離線"}</p>
              <p>最後連線 {formatTime(device.lastSeenAt)}</p>
              {device.connection === "online" ? <p role="status">{device.companyCheck === "ready" && !device.companyCheckCanEnable
                ? "授權已變更或停用，請確認金鑰後重新檢查處理功能。"
                : device.companyCheck ? companyCheckMessage[device.companyCheck] : "請先檢查此主機的解析元件與授權。"}</p> : null}
              {device.connection === "online" && device.companyCheckEvidence && <ul>
                {device.companyCheckEvidence.capabilities.map(item => <li key={item.code}>
                  {capabilityLabels[item.code] ?? "其他項目"} · {item.status === "ready" ? "檢查通過" : "未通過"}
                </li>)}
              </ul>}
              {device.connection === "online" && device.companyCheckEvidence ? <details><summary>技術資訊</summary><div className="windows-service-company-check-evidence" aria-label="公司共用電腦能力驗證證據">
                <p>本次驗證：{formatTime(device.companyCheckEvidence.checkedAt)} · 服務版本 {device.companyCheckEvidence.serviceVersion} · 金鑰版本 {device.companyCheckEvidence.keyVersion ?? "環境金鑰"}</p>
                <ul>
                  {device.companyCheckEvidence.capabilities.map(capability => <li key={capability.code}>
                    <strong>{companyCheckCapabilityLabels[capability.code] ?? capability.code}</strong>：
                    {capability.status === "ready" ? "通過" : companyCheckIssueMessage[capability.issueCode ?? ""] ?? "未通過"}
                    {` · 樣本 ${capability.fixture}`}
                    {capability.output ? ` · ${capability.output.width} × ${capability.output.height} px` : ""}
                    {capability.sourceSha256 ? <span title={capability.sourceSha256}> · 樣本 SHA-256 {capability.sourceSha256.slice(0, 12)}…</span> : null}
                  </li>)}
                </ul>
              </div></details> : null}
              {device.connection === "online" ? <button className="secondary-button" type="button"
                disabled={busy || device.companyCheck === "pending"}
                onClick={() => void configureCompanyParser(device, "check")}>檢查處理功能</button> : null}
              {device.companyDispatchEnabled ? <button className="secondary-button" type="button" disabled={busy}
                onClick={() => void configureCompanyParser(device, "pause")}>暫停共用處理</button>
                : companyCheckReady(device) && device.connection === "online" ? <button className="primary-button" type="button"
                  disabled={busy} onClick={() => void configureCompanyParser(device, "enable")}>啟用共用處理</button> : null}
            </div>
          )) : <p>已連結的主機可在下方電腦清單選「設為公司共用電腦」。新主機請先安裝圖檔處理器並連結。</p>}
        <details>
          <summary>查看檢查步驟</summary>
          <ol>
            <li>在處理電腦的「%ProgramData%\AI-PDM Windows Service\company-parser-check\fixtures」放入受控樣本：`3d-preview.SLDPRT`（至少一個非空自訂屬性）、已儲存預覽的 `2d-preview.SLDDRW`，以及 `assembly\main.SLDASM` 和它引用的 `.SLDASM`／`.SLDPRT` 檔案。組立樣本須可完成參照解析並至少有一筆 BOM 列；不可用捷徑、連結或外部路徑。只放經 IT 核准的測試副本，不要移動正式主檔。各樣本獨立驗證，缺一項不會跳過其他項。</li>
            <li>確認服務帳號可讀取此目錄，再按「檢查處理功能」。頁面會分別驗證 3D PNG、2D PNG、原生屬性標記及組立參照／BOM，並顯示輸出尺寸、檔案雜湊及診斷分類；不會顯示絕對路徑、金鑰或原始日誌。</li>
            <li>確認主機已開機、未休眠，並檢查「AI-PDM Windows Parsing Service」是否正在執行。</li>
            <li>確認主機能連到連結時選用的 AI-PDM 網址。若使用代理伺服器，請確認背景服務帳號也可連線。</li>
            <li>若服務無法啟動，在事件檢視器查看 Windows 系統事件及 Microsoft → Windows → CodeIntegrity → Operational，核對時間、檔名與發行者。若確認被封鎖，請由 IT 檢查受信任的安裝版本與公司原則。</li>
            <li>檢查同一台主機是否有兩個服務程序，並核對安裝版本。解除連結過的主機要由管理員重新設定。</li>
          </ol>
        </details>
      </section> : null}

      {!pairing && state !== "forbidden" && state !== "signin" ? <section className="panel windows-service-device-panel">
        <div className="panel-header">
          <div><h2>{canManageAll ? "已連結電腦" : "我的電腦"}</h2>{devices.some(device => device.connection === "offline") && <p>電腦重新上線後會接續處理。</p>}</div>
          <button className="secondary-button" type="button" disabled={busy || state === "loading"} onClick={() => void loadDevices()}><RefreshCw size={16} aria-hidden="true" />重新整理</button>
        </div>
        <div className="table-wrap">
          <table className="windows-service-table">
            {devices.length > 0 && <thead><tr><th>電腦</th><th>版本</th><th>連線</th><th>詳細資訊</th><th><span className="sr-only">操作</span></th></tr></thead>}
            <tbody>
              {state === "loading" ? <tr><td colSpan={5}><LoadingIndicator>正在讀取...</LoadingIndicator></td></tr> : null}
              {state === "error" ? <tr><td colSpan={5}>目前無法讀取清單。</td></tr> : null}
              {state === "ready" && devices.length === 0 ? <tr><td colSpan={5}>尚未連結處理電腦。</td></tr> : null}
              {state === "ready" ? devices.map((device) => <tr key={device.id}>
                <td><strong>{device.name}</strong></td>
                <td>{device.serviceVersion}</td>
                <td><span className={`windows-service-status is-${device.connection}`}>{device.connection === "online" ? "在線" : device.connection === "offline" ? "離線" : "已解除"}</span></td>
                <td><details><summary>可處理項目</summary><div className="windows-service-capabilities">{device.capabilities.length ? device.capabilities.map((capability) => <span className={`is-${capability.status}`} key={capability.code}>{capabilityLabels[capability.code] ?? "其他項目"} · {capability.status === "ready" ? "可用" : capability.status === "blocked" ? "不可用" : "受限"}</span>) : <span className="is-blocked">尚未就緒</span>}</div>最後連線 {formatTime(device.lastSeenAt)}</details></td>
                <td>{canManageAll && device.status === "active" && !device.isCompanyParser && !hasActiveCompanyParser ? (
                  <button className="secondary-button" type="button" disabled={busy} onClick={() => void configureCompanyParser(device, "promote")}>設為公司共用電腦</button>
                ) : null}
                {device.status === "active" && (device.ownedByCurrentUser || canManageAll) ? <button className="danger-button" type="button" disabled={busy} onClick={() => void revoke(device)}><ShieldOff size={15} aria-hidden="true" />解除連結</button> : null}</td>
              </tr>) : null}
            </tbody>
          </table>
        </div>
      </section> : null}
    </div>
  );
}
