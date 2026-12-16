"use client";

import { usePdmPermissions } from "@/components/pdm-permission-provider";
import { pdmPermissionFetch as fetch } from "@/lib/pdm-permission-client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { Download, Eye, RotateCcw, Trash2, Upload } from "lucide-react";
import { FileDropzone } from "@/components/file-dropzone";
import { PdmEditPageFrame, type PdmEditPageStatus } from "@/components/pdm-edit-page-frame";
import { formatBytes } from "@/lib/format-file-size";
import { pdmFileReadHref } from "@/lib/pdm-file-read-contract";

type PartAttachment = {
  id: string;
  entityId: string;
  displayName: string;
  description: string;
  fileName: string;
  fileExt: string;
  mimeType?: string;
  fileSize: number;
  uploadedByName: string | null;
  createdAt: string;
};

type DeletedAttachment = {
  attachment: PartAttachment;
  policy: {
    stageLabel: string;
    actions: { restore?: { allowed: boolean; message?: string } };
  };
};

type PendingAddition = { id: string; name: string };
type AttachmentResponse = { attachments?: PartAttachment[]; pendingRemovalIds?: string[]; pendingAdditions?: PendingAddition[]; error?: unknown };
type DeletedAttachmentResponse = { attachments?: DeletedAttachment[]; pendingRestorationIds?: string[]; pendingAdditions?: PendingAddition[]; error?: unknown };

function responseMessage(body: unknown, fallback: string) {
  if (!body || typeof body !== "object") return fallback;
  const raw = (body as { error?: unknown }).error;
  if (typeof raw === "string" && raw.trim()) {
    const friendlyMessage: Record<string, string> = {
      MASTER_ATTACHMENT_EXTENSION_NOT_ALLOWED: "這個檔案格式目前不支援，請改用受控附件格式。",
      MASTER_ATTACHMENT_FILE_EMPTY: "檔案內容是空的，請重新選取檔案。",
      MASTER_ATTACHMENT_FILE_TOO_LARGE: "檔案大小超過限制，請選擇較小的檔案。",
      MASTER_ATTACHMENT_DUPLICATE_ACTIVE_FILE: "相同檔案已存在於目前附件中。",
      LIFE_ATTACHMENT_DUPLICATE_ACTIVE: "相同檔案已有有效版本，無法還原。"
    };
    return friendlyMessage[raw] ?? raw;
  }
  if (raw && typeof raw === "object" && typeof (raw as { message?: unknown }).message === "string") {
    return String((raw as { message: string }).message).trim() || fallback;
  }
  return fallback;
}

function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${year}/${month}/${day} ${hour}:${minute}`;
}

function attachmentDownloadHref(attachment: PartAttachment) {
  return pdmFileReadHref({
    fileAssetId: attachment.id,
    context: "part_attachment",
    contextId: attachment.entityId,
    bindingId: attachment.id
  });
}

function attachmentPreviewHref(attachment: PartAttachment) {
  return `${attachmentDownloadHref(attachment)}&preview=1`;
}

function previewable(attachment: PartAttachment) {
  const extension = attachment.fileExt.toLowerCase().replace(/^\./u, "");
  return extension === "pdf" || extension === "png" || extension === "jpg" || extension === "jpeg" || attachment.mimeType?.startsWith("image/") === true;
}

export function CanonicalPartAttachmentManager({ partNumber, returnTo, embedded = false, onDirtyChange, saveRef, readonly = false, editHeaders }: { readonly?: boolean; editHeaders?: () => Record<string, string>; saveRef?: Ref<() => Promise<boolean>>; partNumber: string; returnTo: string; embedded?: boolean; onDirtyChange?: (dirty: boolean) => void }) {
  const [status, setStatus] = useState<PdmEditPageStatus>("loading");
  const [attachments, setAttachments] = useState<PartAttachment[]>([]);
  const [pendingRemovalIds, setPendingRemovalIds] = useState<string[]>([]);
  const [pendingAdditions, setPendingAdditions] = useState<PendingAddition[]>([]);
  const [pendingRestorationIds, setPendingRestorationIds] = useState<string[]>([]);
  const [deletedAttachments, setDeletedAttachments] = useState<DeletedAttachment[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const { state: permissionState, allowsAction, allowsPage, retry } = usePdmPermissions();
  const hasManagePermission = allowsAction("numbering.attachments.manage");
  const canManageAttachments = hasManagePermission && !readonly;
  const canReadAttachments = allowsPage("numbering.search");
  const uploadKeys = useRef(new WeakMap<File, string>());
  const mutationKeys = useRef(new Map<string, string>());
  const [previewAttachment, setPreviewAttachment] = useState<PartAttachment | null>(null);
  const [progress, setProgress] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const loadRequestRef = useRef(0);
  const endpoint = useMemo(() => `/api/parts/${encodeURIComponent(partNumber)}/attachments`, [partNumber]);

  useEffect(() => { onDirtyChange?.(selectedFiles.length > 0 || busy); }, [busy, onDirtyChange, selectedFiles.length]);

  const refreshAttachments = useCallback(async (includeDeleted: boolean, includeActive: boolean) => {
    if (includeActive) {
      const activeResponse = await fetch(includeDeleted ? `${endpoint}?surface=work` : endpoint, { cache: "no-store" });
      const activeBody = await activeResponse.json().catch(() => null) as AttachmentResponse | null;
      if (activeResponse.status === 404) throw new Error("PART_NUMBER_NOT_FOUND");
      if (!activeResponse.ok) throw new Error(responseMessage(activeBody, "附件清單目前無法載入。"));
      setAttachments(activeBody?.attachments ?? []);
      setPendingRemovalIds(activeBody?.pendingRemovalIds ?? []);
      setPendingAdditions(activeBody?.pendingAdditions ?? []);
    } else { setAttachments([]); setPendingAdditions([]); setPreviewAttachment(null); }
    if (!includeDeleted) { setDeletedAttachments([]); return; }
    const deletedResponse = await fetch(`${endpoint}?surface=deleted_data`, { cache: "no-store" });
    const deletedBody = await deletedResponse.json().catch(() => null) as DeletedAttachmentResponse | null;
    if (deletedResponse.status === 404) throw new Error("PART_NUMBER_NOT_FOUND");
    if (!deletedResponse.ok) throw new Error(responseMessage(deletedBody, "已刪除附件目前無法載入。"));
    setDeletedAttachments(deletedBody?.attachments ?? []);
    if (!includeActive) setPendingAdditions(deletedBody?.pendingAdditions ?? []);
    setPendingRestorationIds(deletedBody?.pendingRestorationIds ?? []);
  }, [endpoint]);

  const load = useCallback(async () => {
    if (permissionState.kind !== "ready") return;
    const requestId = ++loadRequestRef.current;
    setStatus("loading");
    setError("");
    try {
      await refreshAttachments(hasManagePermission, canReadAttachments);
      if (requestId !== loadRequestRef.current) return;
      setStatus("ready");
    } catch (loadError) {
      if (requestId !== loadRequestRef.current) return;
      if (loadError instanceof Error && loadError.message === "PART_NUMBER_NOT_FOUND") setStatus("not_found");
      else {
        setError(loadError instanceof Error ? loadError.message : "附件管理頁目前無法載入。");
        setStatus("error");
      }
    }
  }, [refreshAttachments, permissionState.kind, hasManagePermission, canReadAttachments]);

  useEffect(() => { void load(); }, [load]);

  async function uploadSelectedFiles() {
    if (busy || !selectedFiles.length || !canManageAttachments) return false;
    const headers = editHeaders?.();
    const pendingFiles = [...selectedFiles];
    let uploadedCount = 0;
    let stagedCount = 0;
    let refreshed = false;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      for (let index = 0; index < pendingFiles.length; index += 1) {
        const file = pendingFiles[index];
        setProgress(`上傳中 ${index + 1}/${pendingFiles.length}：${file.name}`);
        const form = new FormData();
        form.set("file", file);
        const key = uploadKeys.current.get(file) ?? crypto.randomUUID();
        uploadKeys.current.set(file, key);
        const response = await fetch(endpoint, { method: "POST", headers: { ...headers, "idempotency-key": key }, body: form });
        const body = await response.json().catch(() => null);
        if (!response.ok) {
          setSelectedFiles(pendingFiles.slice(index));
          throw new Error(responseMessage(body, `「${file.name}」上傳失敗。`));
        }
        uploadKeys.current.delete(file);
        if (body?.attachment?.staged) stagedCount += 1;
        uploadedCount += 1;
      }
      setSelectedFiles([]);
    } catch (uploadError) {
      // Also retain only unfinished files after a network/response failure.
      // Successful earlier files must not become new commands on retry.
      setSelectedFiles(pendingFiles.slice(uploadedCount));
      setError(uploadError instanceof Error ? uploadError.message : "附件上傳失敗。");
      if (uploadedCount > 0) setNotice(`已完成 ${uploadedCount} 個附件；尚未完成的檔案仍保留在選取清單。`);
    } finally {
      try {
        await refreshAttachments(hasManagePermission, canReadAttachments);
        refreshed = true;
        if (uploadedCount === pendingFiles.length) setNotice(stagedCount
          ? `已上傳 ${uploadedCount} 個附件，其中 ${stagedCount} 個待核准新增。` : canReadAttachments
          ? `已上傳 ${uploadedCount} 個附件。`
          : "上傳已接收；目前沒有查看有效附件的權限，請公司管理員確認有效指派後重新整理。");
      } catch {
        setNotice("");
        setAttachments([]);
        setDeletedAttachments([]);
        setPreviewAttachment(null);
        setStatus("error");
        const refreshMessage = uploadedCount > 0
          ? "上傳已接收，但附件清單重新載入失敗，請重新整理後確認。"
          : "附件清單重新載入失敗，請重新整理後確認。";
        setError(current => current ? `${current} ${refreshMessage}` : refreshMessage);
      }
      setProgress("");
      setBusy(false);
    }
    return refreshed && uploadedCount === pendingFiles.length;
  }
  useImperativeHandle(saveRef, () => uploadSelectedFiles);

  function mutationKey(operation: "delete" | "restore", attachmentId: string) {
    const identity = `${operation}:${attachmentId}`;
    const key = mutationKeys.current.get(identity) ?? crypto.randomUUID();
    mutationKeys.current.set(identity, key);
    return key;
  }

  async function reloadAfterAcceptedMutation(successMessage: string, failureMessage: string) {
    setAttachments([]);
    setDeletedAttachments([]);
    setPreviewAttachment(null);
    setStatus("loading");
    try {
      await refreshAttachments(hasManagePermission, canReadAttachments);
      setStatus("ready");
      setNotice(successMessage);
    } catch {
      setAttachments([]);
      setDeletedAttachments([]);
      setPreviewAttachment(null);
      setStatus("error");
      setError(failureMessage);
    }
  }

  async function deleteAttachment(attachment: PartAttachment) {
    if (!canManageAttachments || busy || !window.confirm(`確定移除「${attachment.displayName || attachment.fileName}」？`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${endpoint}/${encodeURIComponent(attachment.id)}`, {
        method: "DELETE",
        headers: { ...editHeaders?.(), "content-type": "application/json", "idempotency-key": mutationKey("delete", attachment.id) },
        body: JSON.stringify({ reason: "由料號附件管理頁刪除" })
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(responseMessage(body, "附件刪除失敗。"));
      mutationKeys.current.delete(`delete:${attachment.id}`);
      if (body?.staged === true) {
        setPendingRemovalIds(current => [...new Set([...current, attachment.id])]);
        setNotice(`「${attachment.displayName || attachment.fileName}」已列入料號變更，核准後移除。`);
        return;
      }
      await reloadAfterAcceptedMutation("附件已移至已刪除區，可於本頁還原。", "刪除已完成，但附件清單重新載入失敗，請重新載入確認。");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "附件刪除失敗。");
    } finally {
      setBusy(false);
    }
  }

  async function restoreAttachment(deleted: DeletedAttachment) {
    if (!canManageAttachments || busy || deleted.policy.actions.restore?.allowed !== true) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${endpoint}/${encodeURIComponent(deleted.attachment.id)}/restore`, {
        method: "POST",
        headers: { ...editHeaders?.(), "content-type": "application/json", "idempotency-key": mutationKey("restore", deleted.attachment.id) },
        body: JSON.stringify({ reason: "由料號附件管理頁還原" })
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(responseMessage(body, "附件還原失敗。"));
      mutationKeys.current.delete(`restore:${deleted.attachment.id}`);
      if (body?.staged === true) {
        setPendingRestorationIds(current => [...new Set([...current, deleted.attachment.id])]);
        setNotice(`「${deleted.attachment.displayName || deleted.attachment.fileName}」已列入料號變更，核准後還原。`);
        return;
      }
      await reloadAfterAcceptedMutation("附件已還原。", "還原已完成，但附件清單重新載入失敗，請重新載入確認。");
    } catch (restoreError) {
      setError(restoreError instanceof Error ? restoreError.message : "附件還原失敗。");
    } finally {
      setBusy(false);
    }
  }

  return <PdmEditPageFrame
    returnHref={returnTo}
    eyebrow="料號附件"
    title="管理附件"
    subtitle={`料號 ${partNumber}`}
    headingLayout="breadcrumb"
    status={permissionState.kind === "loading" ? "loading" : permissionState.kind === "ready" ? status : "error"}
    error={permissionState.kind === "unavailable" ? "目前無法確認附件操作權限，請重試。" : permissionState.kind === "unauthenticated" ? "登入已失效，請重新登入。" : error}
    notice={notice}
    isDirty={selectedFiles.length > 0}
    onRetry={() => permissionState.kind === "unavailable" ? retry() : void load()}
    embedded={embedded}
  >
    {canManageAttachments ? <section className="pdm-edit-page-card part-attachment-upload-card" aria-label="附件上傳">
      <FileDropzone label="拖放附件到這裡，或按一下選取" description="可一次選取多個檔案。" multiple selectedFiles={selectedFiles} disabled={busy} variant="compact" onFilesSelected={setSelectedFiles} onClearSelected={() => setSelectedFiles([])} />
      <div className="part-attachment-upload-actions">{progress ? <span className="part-attachment-progress" role="status">{progress}</span> : null}<button className="primary-button" type="button" disabled={busy || selectedFiles.length === 0} onClick={() => void uploadSelectedFiles()}><Upload size={16} aria-hidden="true" />{busy && progress ? "上傳中…" : `上傳${selectedFiles.length ? ` ${selectedFiles.length} 個附件` : "附件"}`}</button></div>
    </section> : null}

    <section className="pdm-edit-page-card" aria-labelledby="part-attachment-list-title">
      <div className="pdm-edit-page-card-heading"><div><h2 id="part-attachment-list-title">目前附件</h2></div></div>
      {!canReadAttachments ? <p className="canonical-empty">目前沒有查看有效附件的權限。</p> : attachments.length ? <ul className="part-attachment-list">{attachments.map((attachment) => <li key={attachment.id}>
        <div className="part-attachment-copy"><strong title={attachment.fileName}>{attachment.displayName || attachment.fileName}</strong><span>{formatBytes(attachment.fileSize)} · {formatDateTime(attachment.createdAt)}</span>{attachment.description ? <p>{attachment.description}</p> : null}</div>
        <div className="part-attachment-actions">{previewable(attachment) ? <button className="secondary-button" type="button" onClick={() => setPreviewAttachment((current) => current?.id === attachment.id ? null : attachment)}><Eye size={15} aria-hidden="true" />{previewAttachment?.id === attachment.id ? "關閉預覽" : "預覽"}</button> : null}<a className="secondary-button" href={attachmentDownloadHref(attachment)} download={attachment.fileName} aria-label={`下載 ${attachment.fileName}`} title={`下載 ${attachment.fileName}`}><Download size={15} aria-hidden="true" />下載</a>{canManageAttachments ? <button className="danger-button" type="button" disabled={busy || pendingRemovalIds.includes(attachment.id)} onClick={() => void deleteAttachment(attachment)}><Trash2 size={15} aria-hidden="true" />{pendingRemovalIds.includes(attachment.id) ? "待核准移除" : "刪除"}</button> : null}</div>
        {previewAttachment?.id === attachment.id ? <div className="part-attachment-preview" role="region" aria-label={`${attachment.fileName} 預覽`}>{attachment.fileExt.toLowerCase().replace(/^\./u, "") === "pdf" ? <iframe src={attachmentPreviewHref(attachment)} title={`${attachment.fileName} PDF 預覽`} /> : <img src={attachmentPreviewHref(attachment)} alt={attachment.displayName || attachment.fileName} />}</div> : null}
      </li>)}</ul> : <p className="canonical-empty">尚無附件</p>}
      {pendingAdditions.length ? <ul className="part-attachment-list" aria-label="待核准新增附件">{pendingAdditions.map(file =>
        <li key={file.id}><strong>{file.name}</strong><span>待核准新增</span></li>)}</ul> : null}
    </section>

    {hasManagePermission ? <details className="pdm-edit-page-card part-attachment-deleted">
      <summary>已刪除附件 <span>{deletedAttachments.length}</span></summary>
      {deletedAttachments.length ? <ul className="part-attachment-list is-deleted">{deletedAttachments.map((deleted) => {
        const canRestore = canManageAttachments && deleted.policy.actions.restore?.allowed === true;
        return <li key={deleted.attachment.id}><div className="part-attachment-copy"><strong>{deleted.attachment.displayName || deleted.attachment.fileName}</strong><span>{deleted.policy.stageLabel}</span>{!canRestore && deleted.policy.actions.restore?.message ? <p>{deleted.policy.actions.restore.message}</p> : null}</div><div className="part-attachment-actions"><button className="secondary-button" type="button" disabled={busy || !canRestore || pendingRestorationIds.includes(deleted.attachment.id)} title={canRestore ? "還原附件" : deleted.policy.actions.restore?.message || "目前不可還原"} onClick={() => void restoreAttachment(deleted)}><RotateCcw size={15} aria-hidden="true" />{pendingRestorationIds.includes(deleted.attachment.id) ? "待核准還原" : "還原"}</button></div></li>;
      })}</ul> : <p className="canonical-empty">目前沒有已刪除附件</p>}
    </details> : null}
  </PdmEditPageFrame>;
}
