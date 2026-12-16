"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { notifyPdmApprovalInboxChanged } from "@/lib/pdm-current-user-client";
import { pdmPermissionFetch } from "@/lib/pdm-permission-client";
import { ArrowLeft, LoaderCircle, RefreshCcw } from "lucide-react";
import { CanonicalReviewPackageWorkspace,
  type CanonicalReviewPackageShell } from "@/components/canonical-review-package-workspace";
import { normalizePdmApprovalReturnTo } from "@/lib/pdm-review-navigation";

type LegacyReview = Pick<CanonicalReviewPackageShell, "requestId" | "rowVersion" | "requestKind" | "entityType"> &
  { schemaVersion: "legacy-v1"; code: string };
type ReviewResponse = {
  data?: CanonicalReviewPackageShell | LegacyReview;
  meta?: { contractToken?: string };
  code?: string;
};

export function ApprovalRequestWorkspace({ requestId }: { requestId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = normalizePdmApprovalReturnTo(searchParams.get("returnTo"));
  const [shell, setShell] = useState<CanonicalReviewPackageShell | LegacyReview | null>(null);
  const [contractToken, setContractToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/pdm/review-requests/${encodeURIComponent(requestId)}?includePrimary=true`,
        { cache: "no-store" });
      const body = await response.json().catch(() => ({})) as ReviewResponse;
      if (!response.ok) {
        throw new Error(response.status === 404
          ? "找不到這筆可處理的審核。"
          : body.code === "auth_session_invalid" ? "請重新登入後再開啟審核。" : "審核明細目前無法載入。");
      }
      if (body.data?.schemaVersion === "legacy-v1" && body.data.requestId === requestId &&
          body.data.code && body.meta?.contractToken) {
        setShell(body.data);
        setContractToken(body.meta.contractToken);
        return;
      }
      if (!body.data || body.data.schemaVersion === "legacy-v1" || !["pdm-review-package-v2", "pdm-review-package-v3"].includes(body.data.schemaVersion ?? "") ||
        !["drawing", "part"].includes(body.data.entityType ?? "")) {
        throw new Error("此審核尚未轉換為 Principal 審核包。");
      }
      setShell(body.data);
      setContractToken(body.meta?.contractToken ?? "");
    } catch (caught) {
      setShell(null);
      setError(caught instanceof Error ? caught.message : "審核明細目前無法載入。");
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => { void load(); }, [load]);

  if (shell?.schemaVersion === "legacy-v1" && shell.requestId === requestId) {
    return <LegacyReturn key={requestId} item={shell} token={contractToken} returnTo={returnTo} />;
  }
  if (shell && shell.schemaVersion !== "legacy-v1" && shell.requestId === requestId) return <CanonicalReviewPackageWorkspace requestId={requestId}
    returnTo={returnTo} initialShell={shell} initialContractToken={contractToken} />;
  if (loading) return <main className="dev079-workspace-loading" role="status">
    <LoaderCircle className="spin" size={20} />正在載入審核工作區...
  </main>;
  return <main className="dev079-workspace-state">
    <h1>審核工作區</h1>
    <p role="alert">{error || "找不到這筆審核。"}</p>
    <button className="secondary-button" type="button" onClick={() => router.push(returnTo)}>
      <ArrowLeft size={16} />返回審核清單
    </button>
    <button className="secondary-button" type="button" onClick={() => void load()}>
      <RefreshCcw size={16} />重新載入
    </button>
  </main>;
}

function LegacyReturn({ item, token, returnTo }: { item: LegacyReview; token: string; returnTo: string }) {
  const router = useRouter();
  const attempt = useRef("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function sendBack() {
    if (busy) return;
    setBusy(true);
    setError("");
    attempt.current ||= crypto.randomUUID();
    try {
      const response = await pdmPermissionFetch(`/api/pdm/review-requests/${encodeURIComponent(item.requestId)}/decisions`, {
        method: "POST", headers: { "content-type": "application/json", "if-match": `"${item.rowVersion}"`,
          "idempotency-key": attempt.current, "x-pdm-workbench-contract": token },
        body: JSON.stringify({ decision: "return_for_correction" })
      });
      if (!response.ok || (await response.json()).data?.acknowledged !== true) {
        setError("未確認退回結果，請返回審核清單核對。");
        return;
      }
      notifyPdmApprovalInboxChanged();
      router.push(returnTo);
    } catch {
      setError("未確認退回結果，請返回審核清單核對。");
    } finally { setBusy(false); }
  }
  return <main className="dev079-workspace-state">
    <h1>{item.code} · {item.requestKind === "drawing_rd_void" ? "研發版作廢" : item.entityType === "part" ? "料號變更" : "圖號變更"}</h1>
    <p>舊案缺少完整審核資料。請退回原件，讓編輯者確認後重新送審。</p>
    {error && <p role="alert">{error}</p>}
    <button className="secondary-button" disabled={busy} onClick={() => router.push(returnTo)}>返回審核清單</button>
    <button className="primary-button" disabled={busy || Boolean(error)} onClick={sendBack}>退回修改</button>
  </main>;
}
