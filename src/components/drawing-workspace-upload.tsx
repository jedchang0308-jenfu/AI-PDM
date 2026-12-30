"use client";
import { useEffect, useRef, useState } from "react";
import { LoadingIndicator } from "@/components/loading-indicator";
import { FolderOpen, Plus, UploadCloud } from "lucide-react";
import { droppedDrawingFiles, selectedDrawingFiles, type DrawingUploadFile } from "@/lib/drawing-upload-files";
import { prepareDrawingUpload, type PreparedDrawingUpload } from "@/lib/drawing-upload-archive";
import { AssemblyHttpError, assemblyRequest, uploadAssemblyPackage } from "@/lib/assembly-package-upload-client";
import { pdmPermissionFetch } from "@/lib/pdm-permission-client";
import styles from "./drawing-workspace-upload.module.css";

type Props = { editHeaders?:()=>Record<string,string>; base: string; code: string; compact: boolean; inputId?: string; disabled?: boolean; activePackageId: string | null; downloadHref: string | null; archiveName?: string;
  unfinished?: {packageId:string;fileName:string;transferBusy?:boolean;canFinalize?:boolean;stalled?:boolean;byteSize:number;nextOffset:number};
  onBegin: (attachment?: boolean) => Promise<void | false>; onComplete: () => Promise<void>; onUploadFile: (file: File, key: string, attachment?: boolean) => Promise<void>; onPendingChange: (pending: boolean) => void; onPackageBusy: (busy: boolean) => void };
type Plan = PreparedDrawingUpload & { attachment?: boolean; id: string; replaceId?: string; activePackageId: string | null };
type Task = { id: string; label: string; state: "uploading" | "done" | "failed"; progress?: number; error?: string };
function suggested(choices: DrawingUploadFile[], code: string, archive: File | null) {
  if (choices.length === 1) return choices[0].path;
  const names = [code, code.split("-")[0], archive?.name.replace(/\.zip$/iu, "")].filter(Boolean).map(value => value!.toUpperCase());
  const matches = choices.filter(item => names.includes(item.path.split("/").at(-1)!.replace(/\.[^.]+$/u, "").toUpperCase()));
  return matches.length === 1 ? matches[0].path : "";
}
export function DrawingWorkspaceUpload(props: Props) {
  const input = useRef<HTMLInputElement>(null);
  const report = useRef<HTMLInputElement>(null);
  const directory = useRef<HTMLInputElement>(null);
  function selectFiles(element: HTMLInputElement) {
    const files = Array.from(element.files ?? []);
    element.value = "";
    if (files.length) void accept(Promise.resolve().then(() => selectedDrawingFiles(files)), element === report.current);
  }
  const callbacks = useRef(props); useEffect(() => { callbacks.current = props; }, [props]);
  const pending = useRef(false), started = useRef<Plan | null>(null), completed = useRef(new Set<string>());
  const [over, setOver] = useState(false), [busy, setBusy] = useState(false);
  const [error, setError] = useState(""), [preparing, setPreparing] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null), [drawing, setDrawing] = useState(""), [part, setPart] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [transferring, setTransferring] = useState(false);
  const cancelRequested = useRef(false);
  const transferId = useRef<string | null>(null);
  const unfinished = props.unfinished;
  async function cancelUpload(id: string) {
    const url = props.base + "/" + encodeURIComponent(id);
    const response = await pdmPermissionFetch(url + "/upload", { method: "DELETE", headers: callbacks.current.editHeaders?.() }).catch(()=>null);
    if (response && !response.ok && response.status < 500) {
      const error = (await response.json().catch(()=>null))?.error;
      throw new AssemblyHttpError(error?.message || "無法取消，請重新確認上傳狀態。",response.status,error?.code);
    }
    const check = await pdmPermissionFetch(url, { cache: "no-store" });
    if (!check.ok || (await check.json()).data?.status !== "cancelled") throw new Error("請重新確認上傳狀態。");
  }
  function resetSelection() {
    setPlan(null); setTasks([]); setError(""); callbacks.current.onPendingChange(false);
  }
  async function confirmReceipt() {
    if (pending.current || props.disabled || !unfinished?.canFinalize || unfinished.transferBusy) return;
    pending.current = true; setBusy(true); callbacks.current.onPackageBusy(true);
    try {
      if (await callbacks.current.onBegin() === false) return;
      try {
        await assemblyRequest(props.base+"/"+encodeURIComponent(unfinished.packageId)+"/finalize", {method:"POST",headers:callbacks.current.editHeaders?.()});
        resetSelection();
      } finally { await callbacks.current.onComplete(); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "請重新確認收件狀態。"); }
    finally { pending.current = false; setBusy(false); callbacks.current.onPackageBusy(false); }
  }
  async function discard() {
    if (pending.current || props.disabled) return;
    if (!unfinished) { resetSelection(); return; }
    if (!window.confirm("取消「" + unfinished.fileName + "」的未完成上傳？已收件的檔案會保留。")) return;
    pending.current = true; setBusy(true); callbacks.current.onPackageBusy(true);
    try { await cancelUpload(unfinished.packageId); resetSelection(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "無法取消上傳。"); }
    finally { pending.current = false; setBusy(false); callbacks.current.onPackageBusy(false); }
  }
  const mounted = useRef(true); useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function accept(files: DrawingUploadFile[] | Promise<DrawingUploadFile[]>, attachment = false) {
    if (props.disabled || pending.current || unfinished?.transferBusy) return;
    pending.current = true; setBusy(true); setError(""); setTasks([]); setPlan(null); started.current = null; completed.current.clear();
    callbacks.current.onPendingChange(true); setPreparing("正在整理檔案…");
    try {
      const selected = await files;
      if (!selected.length) { callbacks.current.onPendingChange(false); return; }
      if (attachment) {
        if (selected.length !== 1 || !/\.pdf$/iu.test(selected[0].file.name)) throw new Error("一般附件限單份 PDF。");
        setPlan({ id: crypto.randomUUID(), attachment, activePackageId: props.activePackageId,
          archive: null, files: selected, fileCount: 1, drawingChoices: [], partChoices: [] });
        return;
      }
      const loadExisting = async () => {
        if (!props.downloadHref) throw new Error("本版組立檔案無法下載，請確認權限後重試。");
        const response = await pdmPermissionFetch(props.downloadHref, { cache: "no-store" });
        if (!response.ok) throw new Error("無法讀取本版組立檔案，請確認下載權限後重試。");
        return new File([await response.blob()], props.archiveName || "assembly.zip");
      };
      const mixedZip = selected.some(item => /\.zip$/iu.test(item.path));
      const prepared = await prepareDrawingUpload(selected, { code: props.code,
        existingArchive: props.downloadHref && !mixedZip ? await loadExisting() : undefined,
        loadExisting: props.downloadHref && mixedZip ? loadExisting : undefined });
      if (!mounted.current) return;
      if (props.activePackageId && prepared.replacesGroup &&
        !window.confirm("這份 ZIP 含組立檔，將取代本版整組檔案。未包含的原檔不會保留在本版。若只需補件，請改選零件檔或不含組立檔的 ZIP。確定取代？")) {
        callbacks.current.onPendingChange(false); return;
      }
      setDrawing(suggested(prepared.drawingChoices, props.code, prepared.archive)); setPart(suggested(prepared.partChoices, props.code, prepared.archive));
      if (prepared.archive && unfinished && !window.confirm("重新上傳將捨棄「" + unfinished.fileName + "」的未完成進度。繼續嗎？")) {
        callbacks.current.onPendingChange(false); return;
      }
      setPlan({ ...prepared, id: crypto.randomUUID(), activePackageId: props.activePackageId, replaceId: prepared.archive ? unfinished?.packageId : undefined });
    } catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : "無法整理檔案，請重新選擇。"); }
    finally { pending.current = false; if (mounted.current) { setBusy(false); setPreparing(""); } }
  }
  async function run(current: Plan, selectedDrawing: string, selectedPart: string) {
    if (props.disabled || pending.current) return;
    pending.current = true; setBusy(true); setError(""); setPreparing("正在準備上傳…"); callbacks.current.onPackageBusy(true);
    const list = [...current.files, ...current.drawingChoices.filter(item => item.path === selectedDrawing), ...current.partChoices.filter(item => item.path === selectedPart)];
    let begun = false, failed = false;
    const update = (task: Task) => { if (mounted.current) setTasks(rows => [...rows.filter(row => row.id !== task.id), task]); };
    try {
      if (await (current.attachment ? callbacks.current.onBegin(true) : callbacks.current.onBegin()) === false) { resetSelection(); return; }
      begun = true; setPreparing("");
      if (current.archive && !completed.current.has(current.id)) {
        const task = { id: current.id, label: `組立檔案 · ${current.fileCount} 個檔案`, state: "uploading" as const };
        update(task);
        try {
          if (current.replaceId && !completed.current.has("cancel:"+current.replaceId)) {
            await cancelUpload(current.replaceId);
            completed.current.add("cancel:"+current.replaceId);
          }
          cancelRequested.current = false;
          transferId.current = null;
          setTransferring(true);
          await uploadAssemblyPackage(props.base, current.archive, current.activePackageId, { idempotencyKey: current.id, editHeaders: props.editHeaders?.(),
            onStart: id => { transferId.current = id; },
            stopRequested: () => cancelRequested.current,
            onRetry: () => setPreparing("正在恢復連線…"),
            onProgress: bytes => { setPreparing(""); update({ ...task, progress: Math.floor(100 * bytes / current.archive!.size) }); }
          });
          completed.current.add(task.id); update({ ...task, state: "done", progress: 100 });
        } catch (reason) {
          if (cancelRequested.current && transferId.current && reason instanceof Error && reason.name === "AbortError") {
            await cancelUpload(transferId.current); resetSelection(); return;
          }
          if (reason instanceof TypeError) {
            const interrupted = new Error("上傳中斷，請檢查連線後重試。");
            update({ ...task, state: "failed", error: interrupted.message });
            throw interrupted;
          }
          update({ ...task, state: "failed", error: reason instanceof Error ? reason.message : "上傳失敗" });
          throw reason;
        } finally { setTransferring(false); }
      }
      for (const item of list) {
        const id = current.id + ":" + item.path;
        if (completed.current.has(id)) continue;
        const task = { id, label: item.path, state: "uploading" as const }; update(task);
        try { await (current.attachment ? callbacks.current.onUploadFile(item.file, id, true) : callbacks.current.onUploadFile(item.file, id)); completed.current.add(id); update({ ...task, state: "done" }); }
        catch (reason) { failed = true; update({ ...task, state: "failed", error: reason instanceof Error ? reason.message : "上傳失敗" }); }
      }
      if (!failed) { setPlan(null); setTasks([]); callbacks.current.onPendingChange(false); }
    } catch (reason) {
      if (reason instanceof AssemblyHttpError && [403,409,410,413,422].includes(reason.status) && reason.code!=="UPLOAD_INTERRUPTED") {
        setPlan(null); callbacks.current.onPendingChange(false);
      }
      setError(reason instanceof Error ? reason.message : "上傳未完成，請重試。");
    }
    finally {
      try { if (begun) { setPreparing("正在更新本版檔案狀態…"); await callbacks.current.onComplete(); } }
      catch { if (mounted.current) setError("檔案已上傳，但無法更新畫面，請重新載入。"); }
      finally { callbacks.current.onPackageBusy(false); pending.current = false; if (mounted.current) { setBusy(false); setPreparing(""); } }
    }
  }
  useEffect(() => {
    if (!plan || props.disabled || busy || started.current === plan || (plan.drawingChoices.length && !drawing) || (plan.partChoices.length && !part)) return;
    started.current = plan; void run(plan, drawing, part);
  });
  const blocked = props.disabled || busy || Boolean(unfinished?.transferBusy);
  return <div className={`${styles.control} ${props.compact ? styles.compact : ""} ${over ? styles.over : ""}`}
    onDragOver={event => { event.preventDefault(); if (!blocked) setOver(true); }} onDragLeave={() => setOver(false)}
    onDrop={event => { event.preventDefault(); setOver(false); if (!blocked) void accept(droppedDrawingFiles(event.dataTransfer)); }}>
    <div className={styles.picker}>
    <button type="button" className={styles.drop} disabled={blocked} onClick={() => input.current?.click()}>
      {props.compact ? <Plus size={16} aria-hidden="true" /> : <UploadCloud size={24} aria-hidden="true" />}
      <span>{unfinished ? "重新選檔" : props.compact ? <><span>加入其他檔案</span><small>可以選擇檔案，也可以一次拖曳多個檔案上傳</small></> : "拖入檔案或資料夾，或點此選取"}{!props.compact && <small>ZIP／CAD／PDF</small>}</span>
    </button>
    <button type="button" className={styles.folder} title="加入整個資料夾" aria-label="選取資料夾" disabled={blocked} onClick={() => directory.current?.click()}><FolderOpen size={17} aria-hidden="true" /></button>
    </div>
    <button type="button" className="secondary-button" disabled={blocked} onClick={() => report.current?.click()}>加入 PDF 附件</button>
    <input type="file" hidden ref={report} accept=".pdf" aria-label="一般 PDF 附件" onChange={event => selectFiles(event.currentTarget)} />
    <input type="file" hidden multiple ref={directory} {...{webkitdirectory:""}} aria-label="加入整個資料夾" onChange={event => selectFiles(event.currentTarget)} />
    <input id={props.inputId} ref={input} type="file" hidden multiple aria-label="加入本版檔案" onChange={event => selectFiles(event.currentTarget)} />
    {preparing && <LoadingIndicator>{preparing}</LoadingIndicator>}
    {plan && !busy && !tasks.length && !error && <div className={styles.choices}>
      {plan.drawingChoices.length > 1 && <label>選擇 2D 主檔<select value={drawing} onChange={event => setDrawing(event.target.value)}><option value="">請選擇</option>{plan.drawingChoices.map(item => <option key={item.path} value={item.path}>{item.path}</option>)}</select></label>}
      {plan.partChoices.length > 1 && <label>選擇 3D 主檔<select value={part} onChange={event => setPart(event.target.value)}><option value="">請選擇</option>{plan.partChoices.map(item => <option key={item.path} value={item.path}>{item.path}</option>)}</select></label>}
    </div>}
    {tasks.length > 0 && <ul className={styles.progress} aria-label="檔案上傳進度">{tasks.map(task => <li key={task.id}><span>{task.label}</span><span role={task.state === "failed" ? "alert" : undefined}>{task.state === "done" ? "已完成" : task.state === "failed" ? task.error : <LoadingIndicator>{task.progress === undefined ? "傳輸中…" : "傳輸中 " + task.progress + "%"}</LoadingIndicator>}</span></li>)}</ul>}
    {error && !tasks.some(task => task.error === error) && <p className={styles.error} role="alert">{error}</p>}
    {transferring && <button type="button" className="ghost-button" onClick={() => { cancelRequested.current = true; setPreparing("正在確認上傳結果…"); }}>取消</button>}
    {!busy && unfinished && !plan && <p role="status">{unfinished.fileName} · {Math.floor(100*unfinished.nextOffset/unfinished.byteSize)}% · {unfinished.transferBusy ? "正在確認收件結果…" : unfinished.canFinalize ? "已傳完，請確認收件。" : unfinished.stalled ? "已超過一天未更新，請重新選檔或取消。" : "上次上傳未完成，請重新選檔或取消。"}</p>}
    {!busy && !plan && unfinished?.canFinalize && <button type="button" disabled={blocked} className="secondary-button" onClick={()=>void confirmReceipt()}>確認收件</button>}
    {!busy && plan && (error || tasks.some(task => task.state === "failed")) && <button type="button" disabled={blocked} className="secondary-button" onClick={() => void run(plan, drawing, part)}>重試</button>}
    {!busy && (unfinished || error || plan) && <div className={styles.actions}>
      <button type="button" disabled={blocked} className="ghost-button" onClick={() => void discard()}>{unfinished || plan ? "取消上傳" : "清除提示"}</button>
    </div>}
  </div>;
}
