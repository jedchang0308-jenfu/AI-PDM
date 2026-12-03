"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { usePdmPermissions } from "./pdm-permission-provider";
import { pdmPermissionFetch } from "@/lib/pdm-permission-client";
import { intentToRequest, normalizeCreateError } from "@/lib/canonical-numbering-create-contract";

export function DrawingEarlyPartAction({ rootCode, drawingCode, workId, disabled, onAllocated }: {
  rootCode: string;
  drawingCode: string;
  workId: string;
  disabled: boolean;
  onAllocated: (partNumber: string) => Promise<void>;
}) {
  const { allowsAction } = usePdmPermissions();
  const [preview, setPreview] = useState<{ number: string; reasonRequired: boolean } | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [attempt, setAttempt] = useState<{ key: string; body: string; uncertain: boolean } | null>(null);
  const base = `/api/numbering/roots/${encodeURIComponent(rootCode)}`;
  if (!allowsAction("numbering.create") || !allowsAction("numbering.link_variant")) return null;

  async function act() {
    if (pending.current || disabled) return;
    pending.current = true;
    setBusy(true);
    setError("");
    let currentAttempt = attempt;
    try {
      if (!preview) {
        const response = await pdmPermissionFetch(`${base}/append-policy`, { cache: "no-store" });
        const policy = await response.json();
        if (!response.ok || !policy.nextNumbers?.part || policy.root?.rootCode !== rootCode || policy.locked) {
          setError("目前無法從此圖號領取料號。");
          return;
        }
        setPreview({ number: policy.nextNumbers.part, reasonRequired: policy.reasonRequired === true });
        return;
      }
      const request = intentToRequest({ scope: "existing_root", content: "part", rootCode,
        sourceDrawingWorkId: workId, linkDrawingNumber: drawingCode, appendReason: reason });
      const body = JSON.stringify(request.body);
      if (!currentAttempt) {
        currentAttempt = { key: crypto.randomUUID(), body, uncertain: false };
        setAttempt(currentAttempt);
      }
      const response = await pdmPermissionFetch(`${base}/parts`, { method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": currentAttempt.key }, body: currentAttempt.body });
      const result = await response.json();
      if (!response.ok) {
        if (response.status < 500 && !currentAttempt.uncertain) setAttempt(null);
        else setAttempt({ ...currentAttempt, uncertain: true });
        setError(normalizeCreateError(response.status, result).message);
        return;
      }
      await onAllocated(result.partNumber.partNumber);
      setAttempt(null);
      setPreview(null);
      setReason("");
    } catch {
      if (currentAttempt) setAttempt({ ...currentAttempt, uncertain: true });
      setError(currentAttempt ? "領號結果尚待確認，請重試同一筆領號。" : "讀取預估料號失敗，請重試。");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return <div>
    {preview ? <div>
      <strong>{preview.number}</strong> 草稿 · 製造依據 {drawingCode}
      {preview.reasonRequired ? <label>追加原因<input value={reason} disabled={busy || !!attempt} onChange={event => setReason(event.target.value)} /></label> : null}
    </div> : null}
    <button className="secondary-button" type="button" disabled={disabled || busy || Boolean(preview?.reasonRequired && !reason.trim())} onClick={() => void act()}>
      <Plus size={15} aria-hidden="true" />{preview ? "建立料號並連結此圖" : "新增新料號"}
    </button>
    {preview && !attempt ? <button className="link-button" type="button" disabled={busy} onClick={() => { setPreview(null); setReason(""); setError(""); }}>取消</button> : null}
    {error ? <span role="alert">{error}</span> : null}
  </div>;
}
