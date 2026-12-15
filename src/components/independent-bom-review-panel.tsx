"use client";
import { useMemo, useRef, useState } from "react";
import { bomRequest } from "@/lib/independent-bom/client";
import { compareBomLines, type BomView, type BomViewSelector } from "@/lib/independent-bom/contract";
import styles from "./independent-bom-workspace.module.css";

export const bomPartStatusLabel = (value: string) => ({ Released: "已發行", Active: "已發行", Draft: "尚未發行", Obsolete: "已作廢" })[value] ?? value;
function detail(value: unknown): Record<string, unknown> {
  if (typeof value === "string") { try { value = JSON.parse(value); } catch { return {}; } }
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
export function IndependentBomReviewPanel({ view, onNavigate, onAttempt, onReload }: {
  view: BomView; onNavigate: (target: BomViewSelector) => void; onAttempt: (attempt: number) => void; onReload: () => void;
}) {
  const [busy, setBusy] = useState(false), [reason, setReason] = useState(""), [error, setError] = useState("");
  const attempts = useRef(new Map<string, string>()), review = view.review;
  const differences = useMemo(() => review?.comparison ? compareBomLines(review.comparison.lines, view.payload.lines) : [], [review, view.payload.lines]);
  if (!review || !view.reviewId) return null;
  const currentAttempt = view.reviewAttempt === review.currentAttempt, pending = view.status === "reviewing" && currentAttempt;
  const returnOpinion = [...review.opinions].reverse().find(item => item.event_type === "returned");
  const frozenParts = view.payload.lines.flatMap(line => line.partId ? [{ partId: line.partId, status: line.partStatus ?? "" }] : []);
  const changedParts = review.currentParts.filter(part => frozenParts.some(old => old.partId === part.partId && old.status !== part.status));
  async function decide(operation: "approve" | "return" | "withdraw") {
    if (busy || !pending) return;
    const body = { ...(operation !== "withdraw" ? { operation } : {}), reason, attempt: view.reviewAttempt };
    const fingerprint = JSON.stringify([view.reviewId, view.rowVersion, body]);
    if (!attempts.current.has(fingerprint)) attempts.current.set(fingerprint, crypto.randomUUID());
    setBusy(true); setError("");
    try {
      const result = await bomRequest<{ revisionId?: string }>(`/api/pdm/boms/${encodeURIComponent(view.bomId)}/reviews/${encodeURIComponent(view.reviewId!)}/${operation === "withdraw" ? "withdraw" : "decision"}`, {
        method: "POST", headers: { "content-type": "application/json", "idempotency-key": attempts.current.get(fingerprint)!, "if-match": String(view.rowVersion) }, body: JSON.stringify(body) });
      if (result.revisionId && operation === "approve") onNavigate({ kind: "revision", id: result.revisionId }); else onReload();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "審核操作未完成，請重新核對"); }
    finally { setBusy(false); }
  }
  return <section className={styles.review} aria-label="BOM 審核">
    <div className={styles.cadHeading}><strong>{view.purpose === "formal" ? "正式發行" : "研發發行"} · 來源 {view.label}</strong>
      <label>送審內容<select value={view.reviewAttempt} onChange={event => onAttempt(Number(event.target.value))} disabled={busy}>
        {review.attempts.map(item => <option key={item.attempt} value={item.attempt}>第 {item.attempt} 次 · {item.actor_name}</option>)}</select></label>
    </div>
    {!currentAttempt && <p role="status">正在查看先前送審快照；審核動作只適用最新一次送審。</p>}
    {view.status === "returned" && returnOpinion && <p className={styles.missing}>退回意見：{String(detail(returnOpinion.detail).reason ?? "")}</p>}
    {view.status === "returned" && review.editableWorkId && view.rights.edit && <button className="secondary-button" disabled={busy}
      onClick={() => onNavigate({ kind: "work", id: review.editableWorkId! })}>更正 {view.label} 並重送</button>}
    {view.payload.noChildrenConfirmed && <p>已確認本母件無下階用料</p>}
    {review.cadAfterSubmission.changes.length > 0 && <div role="status"><p>送審後 CAD 有變更；本次核准仍發行目前查看的送審內容。</p>
      {review.cadAfterSubmission.changes.map(change => <small key={change.key} className={styles.status}>
        {change.before?.number || change.after?.number || change.before?.name || change.after?.name}：送審時 CAD {change.before?.quantity ?? "—"} {change.before?.unit}
        ，新 CAD {change.after?.quantity ?? "—"} {change.after?.unit}</small>)}
    </div>}
    {!review.cadAfterSubmission.available && view.payload.source && <small className={styles.status}>目前無法核對 CAD 後續變更；送審快照仍保留。</small>}
    {changedParts.length > 0 && <details><summary>料號狀態已更新</summary>{changedParts.map(part => <p key={part.partId}>{part.number}：送審時 {bomPartStatusLabel(frozenParts.find(old => old.partId === part.partId)!.status)}，目前 {bomPartStatusLabel(part.status)}</p>)}</details>}
    <details><summary>{!review.comparison ? "首次建立，沒有比較基準" : view.reviewAttempt! > 1 ? "相較前次送審" : review.formalComparison?.selected ? "相較現行正式版 " + review.formalComparison.label : "相較開稿來源"}</summary>
      {review.comparison && (differences.length ? differences.map(diff => <div className={styles.cadRow} key={diff.id}>
        <strong>{diff.after?.number || diff.before?.number || diff.after?.name || diff.before?.name} · {!diff.before ? "新增" : !diff.after ? "移除" : "變更"}</strong>
        <small>原用量 {diff.before?.quantity ?? "—"} {diff.before?.unit} → 本次 {diff.after?.quantity ?? "—"} {diff.after?.unit}
          {diff.before && diff.after && diff.before.included !== diff.after.included ? ` · ${diff.after.included === false ? "不納入" : "納入"}` : ""}
          {diff.before && diff.after && diff.before.parentId !== diff.after.parentId ? " · 父件已變更" : ""}</small>
      </div>) : <p>用料內容沒有差異。</p>)}
    </details>
    <details><summary>審核紀錄</summary>{review.opinions.filter(item => ["returned", "withdrawn", "released"].includes(item.event_type)).map((item, index) =>
      <p key={index}>{item.actor_name} · {item.event_type === "returned" ? "退回" : item.event_type === "withdrawn" ? "撤回" : "核准並發行"}
        {detail(item.detail).reason ? `：${String(detail(item.detail).reason)}` : ""}</p>)}</details>
    {pending && <>
      {(view.rights.review || view.rights.submit) && <label className={styles.reviewReason}>意見{view.rights.review ? "（退回時必填）" : "（撤回時選填）"}
        <textarea value={reason} maxLength={4000} disabled={busy} onChange={event => setReason(event.target.value)} placeholder="需更正的父件、料號及原因" /></label>}
      <div className={styles.cadHeading}>
        {view.rights.review && view.rights.publish && <button className="primary-button" disabled={busy} onClick={() => void decide("approve")}>核准並發行</button>}
        {view.rights.review && <button className="secondary-button" disabled={busy || !reason.trim()} onClick={() => void decide("return")}>退回更正</button>}
        {view.rights.submit && <button className="ghost-button" disabled={busy} onClick={() => void decide("withdraw")}>撤回送審</button>}
      </div>
      {view.rights.review && !view.rights.publish && <small className={styles.status}>核准發行需要同時具備審核與發行權限。</small>}
    </>}
    {error && <p className={styles.missing} role="alert">{error}</p>}
  </section>;
}
