"use client";
import { TaskAssistant, useExtraInfo } from "@jenfu/ui";
import { forgetNumbering, numberingSlot, pendingNumberingKey, reserveNumbering } from "@/lib/numbering-pending";
import { usePdmPermissions } from "./pdm-permission-provider";
import { subscribeWritesPaused, writesPaused } from "@/lib/pdm-service-status";
import { pdmPermissionFetch as fetch } from "@/lib/pdm-permission-client";

import { useSyncExternalStore, useEffect, useId, useMemo, useRef, useState, type FormEvent, type RefObject } from "react";
import {
  intentToRequest,
  normalizeCreateError,
  normalizeCreateIntent,
  suggestCanonicalProductName,
  validateCreateIntent,
  createResultDestination,
  safeCreateReturnTo,
  type CreateGoal,
  type CanonicalNumberingCreateIntent,
  type CreateContent,
  type CreateResult,
  type CreatePurposeCode,
  type CreateScope,
} from "@/lib/canonical-numbering-create-contract";
import {
  CANONICAL_NUMBERING_ITEM_KIND_OPTIONS,
  type CanonicalNumberingItemKind,
} from "@/lib/numbering-item-kind";
import { LockKeyhole } from "lucide-react";
import { LoadingIndicator } from "@/components/loading-indicator";
import type { NumberingStructureType } from "@/lib/numbering-structure-type";
import { usePdmLocalDraft } from "./use-pdm-local-draft";
import { useUnsavedChangesGuard } from "./use-unsaved-changes-guard";
import { useRouter } from "next/navigation";
import { NumberingFieldHelp } from "./numbering-field-help";
import styles from "./canonical-numbering-create-form.module.css";

type RootResult = {
  entityType: "part_root";
  entityId: string;
  rootCode: string;
  displayCode: string;
  displayName: string;
  recordStatus: string;
};

type Preview = {
  estimated: true;
  observedAt: string;
  content: CreateContent;
  purposeCode: CreatePurposeCode | null;
  nextNumbers?: { root?: string | null; part?: string | null; drawing?: string | null };
  root?: string | null;
  part?: string | null;
  drawing?: string | null;
};

type Policy = {
  root?: { rootCode?: string; coreName?: string; recordStatus?: string; itemKind?: CanonicalNumberingItemKind };
  inheritedPart?: {
    itemKind: CanonicalNumberingItemKind;
    structureType: NumberingStructureType | "unclassified";
    isUniversal: boolean;
    seriesCode: string | null;
    customSpecification: string | null;
  };
  locked?: boolean;
  profileBlocked?: boolean;
  reasonRequired?: boolean;
  nextNumbers?: { part?: string | null; drawingM?: string | null; drawingR?: string | null };
};

type LoadState<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; message: string };

type FieldKey = "rootCode" | "primaryNoun" | "confirmedName" | "referencePurpose" | "appendReason";

type PendingCreate = { slot: string; key: string; endpoint: string; body: string; intent: CanonicalNumberingCreateIntent; uncertain: boolean };
type ManufacturingDrawing = { drawingNumber: string; purposeCode: string; recordStatus: string };

function InlineError({ id, message }: { id: string; message?: string }) {
  return message ? <span id={id} className="canonical-create-field-error">{message}</span> : null;
}

function describedBy(id: string, message?: string) {
  return message ? id : undefined;
}

export function CanonicalNumberingCreateForm({
  initialFrom = "search",
  initialRoot = "",
  returnTo = "",
  initialGoal = "guided",
}: {
  initialFrom?: "drawing" | "part" | "search";
  initialRoot?: string;
  returnTo?: string;
  initialGoal?: CreateGoal;
}) {
  const canCreate = usePdmPermissions().allowsAction("numbering.create");
  const paused = useSyncExternalStore(subscribeWritesPaused, writesPaused, () => false);
  const router = useRouter();
  const from = initialFrom;
  const safeReturn = safeCreateReturnTo(returnTo) || (from === "drawing" ? "/numbering/drawings" : from === "part" ? "/parts" : "/numbering/search");
  const inputId = useId();
  const initialContent: CreateContent = initialGoal === "guided" ? "part" : initialGoal;
  const [scope, setScope] = useState<CreateScope>(initialRoot ? "existing_root" : "new_root");
  const [content, setContent] = useState<CreateContent>(initialContent);
  const [rootCode, setRootCode] = useState(initialRoot);
  const [rootName, setRootName] = useState("");
  const [rootQuery, setRootQuery] = useState(initialRoot);
  const [rootResults, setRootResults] = useState<RootResult[]>([]);
  const [rootSearchState, setRootSearchState] = useState<LoadState<RootResult[]>>({ status: "idle" });
  const [rootSearchRetry, setRootSearchRetry] = useState(0);
  const [primaryNoun, setPrimaryNoun] = useState("");
  const [nameBrand, setNameBrand] = useState("");
  const [nameSerialIdentifier, setNameSerialIdentifier] = useState("");
  const [confirmedName, setConfirmedName] = useState("");
  const [itemKind, setItemKind] = useState<CanonicalNumberingItemKind>("manufactured");
  const [includePart, setIncludePart] = useState(initialGoal !== "drawing");
  const [includeReferenceDrawing, setIncludeReferenceDrawing] = useState(false);
  const [isUniversal, setIsUniversal] = useState(false);
  const [seriesCode, setSeriesCode] = useState("");
  const [seriesState, setSeriesState] = useState<LoadState<string[]>>({ status: "idle" });
  const [seriesRetry, setSeriesRetry] = useState(0);
  const [customSpecification, setCustomSpecification] = useState("");
  const [purposeCode, setPurposeCode] = useState<CreatePurposeCode>("M");
  const [referencePurpose, setReferencePurpose] = useState("");
  const [appendReason, setAppendReason] = useState("");
  const [newPreviewState, setNewPreviewState] = useState<LoadState<Preview>>({ status: "idle" });
  const [previewRetry, setPreviewRetry] = useState(0);
  const [policyState, setPolicyState] = useState<LoadState<Policy>>({ status: "idle" });
  const [policyRetry, setPolicyRetry] = useState(0);
  const [drawingChoices, setDrawingChoices] = useState<LoadState<{ rootCode: string; drawings: ManufacturingDrawing[] }>>({ status: "idle" });
  const [drawingChoiceRetry, setDrawingChoiceRetry] = useState(0);
  const [drawingChoice, setDrawingChoice] = useState({ rootCode: "", drawingNumber: "" });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CreateResult | null>(null);
  const [resultIntent, setResultIntent] = useState<CanonicalNumberingCreateIntent | null>(null);
  const [attempt, setAttempt] = useState<PendingCreate | null>(null);
  const sending = useRef(false);
  const [tracked, setTracking] = useState<{slot:string;key:string;intent:CanonicalNumberingCreateIntent;owner:string} | null>(null);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const rootInputRef = useRef<HTMLInputElement>(null);
  const primaryNounRef = useRef<HTMLInputElement>(null);
  const confirmedNameRef = useRef<HTMLInputElement>(null);
  const referencePurposeRef = useRef<HTMLInputElement>(null);
  const appendReasonRef = useRef<HTMLInputElement>(null);
  const draftFields = { primaryNoun, nameBrand, nameSerialIdentifier, confirmedName, customSpecification, referencePurpose, appendReason,
    content, itemKind, includePart, includeReferenceDrawing, isUniversal, seriesCode, purposeCode };
  const localDraft = usePdmLocalDraft({
    // Context choices and roots are not restored into another object. Only user-written text is retained.
    record: `numbering-create:${from}:${scope}:${rootCode}`,
    version: JSON.stringify(["create-text-v1", scope === "existing_root" && policyState.status === "ready"
      ? { root: policyState.data.root, inheritedPart: policyState.data.inheritedPart, locked: policyState.data.locked, profileBlocked: policyState.data.profileBlocked, reasonRequired: policyState.data.reasonRequired } : "new"]),
    fields: draftFields,
    labels: { primaryNoun: "主要名詞", nameBrand: "品牌", nameSerialIdentifier: "品名尾碼", confirmedName: "品名", customSpecification: "規格／特性", referencePurpose: "參考用途", appendReason: "追加原因", content: "建立內容", itemKind: "料件類型", includePart: "是否要建料號", includeReferenceDrawing: "包含參考圖", isUniversal: "共用件", seriesCode: "系列代號", purposeCode: "圖號用途" },
    dirty: [primaryNoun, nameBrand, nameSerialIdentifier, confirmedName, customSpecification, referencePurpose, appendReason].some(Boolean), enabled: !result && (scope === "new_root" || policyState.status === "ready" && policyState.data.root?.rootCode === rootCode),
    apply(fields) {
      const string = (key: string) => typeof fields[key] === "string" ? fields[key] as string : "";
      setPrimaryNoun(string("primaryNoun")); setNameBrand(string("nameBrand")); setNameSerialIdentifier(string("nameSerialIdentifier"));
      setConfirmedName(string("confirmedName")); setCustomSpecification(string("customSpecification"));
      setReferencePurpose(string("referencePurpose")); setAppendReason(string("appendReason"));
      if (["part", "drawing", "drawing_part"].includes(string("content"))) setContent(string("content") as CreateContent);
      setIncludePart(typeof fields.includePart === "boolean" ? fields.includePart : string("content") !== "drawing");
      if (["manufactured", "purchased"].includes(string("itemKind"))) setItemKind(string("itemKind") as CanonicalNumberingItemKind);
      if (typeof fields.includeReferenceDrawing === "boolean") setIncludeReferenceDrawing(fields.includeReferenceDrawing);
      if (typeof fields.isUniversal === "boolean") setIsUniversal(fields.isUniversal);
      setSeriesCode(string("seriesCode"));
      if (["M", "R"].includes(string("purposeCode"))) setPurposeCode(string("purposeCode") as CreatePurposeCode);
    },
    reset() { setPrimaryNoun(""); setNameBrand(""); setNameSerialIdentifier(""); setConfirmedName(""); setCustomSpecification(""); setReferencePurpose(""); setAppendReason(""); },
  });
  const rootSearchId = `${inputId}-root-search`;
  const seriesListId = `${inputId}-series-options`;
  const resolvedContent: CreateContent = scope === "new_root"
    ? itemKind === "manufactured" ? includePart ? "drawing_part" : "drawing" : includeReferenceDrawing ? "drawing_part" : "part"
    : content;
  const resolvedPurposeCode: CreatePurposeCode = scope === "new_root"
    ? itemKind === "manufactured" ? "M" : "R"
    : purposeCode;
  const hasPart = resolvedContent !== "drawing";
  const hasDrawing = resolvedContent !== "part";
  const canShowDetails = scope === "new_root" || Boolean(rootCode);
  const seriesLockReason = itemKind === "purchased" ? "外購標準件不分系列" : isUniversal ? "共用件不分系列" : "";
  const activeSeriesCode = seriesLockReason ? "" : seriesCode;
  const selectedDrawing = drawingChoices.status === "ready" && drawingChoices.data.rootCode === rootCode
    && drawingChoice.rootCode === rootCode && drawingChoices.data.drawings.some(item => item.drawingNumber === drawingChoice.drawingNumber)
    ? drawingChoice.drawingNumber : "";
  const canLeave = useUnsavedChangesGuard(!result && ([primaryNoun, confirmedName, appendReason, referencePurpose, customSpecification, nameBrand, nameSerialIdentifier].some(Boolean) || Boolean(attempt)));
  const suggestedName = useMemo(() => suggestCanonicalProductName({
    itemKind,
    primaryNoun,
    seriesCode: activeSeriesCode,
    brand: nameBrand,
    specificationModel: itemKind === "purchased" ? customSpecification : "",
    feature: itemKind === "manufactured" ? customSpecification : "",
    serialIdentifier: nameSerialIdentifier,
  }), [activeSeriesCode, customSpecification, itemKind, nameBrand, nameSerialIdentifier, primaryNoun]);
  const nameDiffersFromSuggestion = Boolean(confirmedName.trim() && suggestedName && confirmedName.trim() !== suggestedName);

  const intent = useMemo<CanonicalNumberingCreateIntent>(() => {
    const partFields = {
      itemKind,
      isUniversal,
      seriesCode: activeSeriesCode,
      customSpecification,
    };
    const drawingFields = { purposeCode: resolvedPurposeCode, referencePurpose };
    if (scope === "new_root") {
      if (itemKind === "manufactured" && !includePart) return { scope, content: "drawing", coreName: confirmedName, itemKind: "manufactured", purposeCode: "M" };
      if (itemKind === "manufactured") {
        return {
          scope,
          content: "drawing_part",
          coreName: confirmedName,
          ...partFields,
          itemKind: "manufactured",
          purposeCode: "M",
          referencePurpose: null,
        };
      }
      if (includeReferenceDrawing) {
        return {
          scope,
          content: "drawing_part",
          coreName: confirmedName,
          ...partFields,
          itemKind: "purchased",
          purposeCode: "R",
          referencePurpose,
        };
      }
      return { scope, content: "part", coreName: confirmedName, ...partFields, itemKind: "purchased" };
    }
    const existingFields = { rootCode, appendReason };
    if (content === "drawing") return { scope, content, ...existingFields, ...drawingFields };
    if (content === "drawing_part") return { scope, content, ...existingFields, ...drawingFields };
    return { scope, content, ...existingFields, linkDrawingNumber: selectedDrawing || null };
  }, [activeSeriesCode, appendReason, confirmedName, content, customSpecification, includePart, includeReferenceDrawing, isUniversal, itemKind, referencePurpose, resolvedPurposeCode, rootCode, scope, selectedDrawing]);

  const { owner } = localDraft;
  const tracking = tracked && tracked.owner === owner && tracked.intent === intent ? tracked : null;
  useEffect(() => {
    if (!owner || attempt || result) return;
    const request = intentToRequest(intent);
    let active = true;
    const slotPromise = numberingSlot(owner, request.endpoint, JSON.stringify(request.body));
    const update = (event?: StorageEvent) => {
      void slotPromise.then(slot => {
        if (!active || (event && event.key !== slot)) return;
        // A sibling may already have completed this request. Keep the original
        // lookup available in this open form even after its storage slot clears.
        const key = event?.newValue ?? pendingNumberingKey(slot);
        if (key && /^[a-f0-9-]{36}$/iu.test(key)) setTracking({slot,key,intent,owner});
      }).catch(() => { /* Submission separately checks storage availability. */ });
    };
    update();
    window.addEventListener("storage", update);
    return () => { active = false; window.removeEventListener("storage", update); };
  }, [owner, intent, attempt, result]);

  useEffect(() => {
    if (scope !== "existing_root" || rootCode || rootQuery.trim().length < 2) {
      setRootResults([]);
      setRootSearchState({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setRootSearchState({ status: "loading" });
      try {
        const response = await fetch(`/api/numbering/search?entityType=part_root&query=${encodeURIComponent(rootQuery.trim())}&limit=20`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const body = await response.json() as { results?: RootResult[] };
        if (!response.ok) throw new Error("搜尋服務暫時無法使用。");
        const rows = body.results ?? [];
        setRootResults(rows);
        setRootSearchState({ status: "ready", data: rows });
      } catch (caught) {
        if (controller.signal.aborted) return;
        setRootResults([]);
        setRootSearchState({ status: "error", message: caught instanceof Error ? caught.message : "搜尋服務暫時無法使用。" });
      }
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [rootCode, rootQuery, rootSearchRetry, scope]);

  useEffect(() => {
    if (scope !== "existing_root" || !rootCode || rootName) return;
    const controller = new AbortController();
    void fetch(`/api/numbering/roots/${encodeURIComponent(rootCode)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => response.ok ? await response.json() as { root?: { coreName?: string; rootCode?: string } } : null)
      .then((body) => {
        const name = body?.root?.coreName?.trim() || "";
        if (name) setRootName(name);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [rootCode, rootName, scope]);

  useEffect(() => {
    if (scope !== "new_root" || itemKind !== "manufactured" || isUniversal) {
      setSeriesState({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    setSeriesState({ status: "loading" });
    void fetch("/api/numbering/series-codes", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json() as { seriesCodeOptions?: string[] };
        if (!response.ok) throw new Error("既有系列代號載入失敗；仍可直接輸入新代號。");
        setSeriesState({ status: "ready", data: body.seriesCodeOptions ?? [] });
      })
      .catch((caught) => {
        if (controller.signal.aborted) return;
        setSeriesState({ status: "error", message: caught instanceof Error ? caught.message : "既有系列代號載入失敗；仍可直接輸入新代號。" });
      });
    return () => controller.abort();
  }, [isUniversal, itemKind, scope, seriesRetry]);

  useEffect(() => {
    if (scope !== "existing_root" || !rootCode) {
      setPolicyState({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    setPolicyState({ status: "loading" });
    void fetch(`/api/numbering/roots/${encodeURIComponent(rootCode)}/append-policy`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json() as Policy;
        if (!response.ok) throw new Error("無法取得追加限制，請重試。");
        setPolicyState({ status: "ready", data: body });
        const name = body.root?.coreName?.trim() || "";
        if (name) setRootName(name);
      })
      .catch((caught) => {
        if (controller.signal.aborted) return;
        setPolicyState({ status: "error", message: caught instanceof Error ? caught.message : "無法取得追加限制，請重試。" });
      });
    return () => controller.abort();
  }, [policyRetry, rootCode, scope]);

  useEffect(() => {
    if (scope !== "new_root") {
      setNewPreviewState({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setNewPreviewState({ status: "loading" });
      try {
        const params = new URLSearchParams({ content: resolvedContent });
        if (resolvedContent !== "part") params.set("purposeCode", resolvedPurposeCode);
        const response = await fetch(`/api/numbering/records/preview?${params.toString()}`, { cache: "no-store", signal: controller.signal });
        const body = await response.json() as Preview;
        if (!response.ok) throw new Error("預估暫時無法取得；實際號碼仍只會在建立時配置。");
        setNewPreviewState({ status: "ready", data: body });
      } catch (caught) {
        if (controller.signal.aborted) return;
        setNewPreviewState({ status: "error", message: caught instanceof Error ? caught.message : "預估暫時無法取得。" });
      }
    }, 260);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [previewRetry, resolvedContent, resolvedPurposeCode, scope]);

  useEffect(() => {
    if (scope !== "existing_root" || !rootCode || content !== "part") {
      setDrawingChoices({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    setDrawingChoices({ status: "loading" });
    void fetch(`/api/numbering/roots/${encodeURIComponent(rootCode)}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json() as { drawingNumbers?: ManufacturingDrawing[] };
        if (!response.ok) throw new Error("製造圖載入失敗；可重試或留白領號。");
        if (!controller.signal.aborted) setDrawingChoices({ status: "ready", data: { rootCode,
          drawings: (body.drawingNumbers ?? []).filter(drawing => ["M", "MA"].includes(drawing.purposeCode)
            && !["obsolete", "merged", "cancelled"].includes(drawing.recordStatus.toLowerCase())) } });
      }).catch(caught => { if (!controller.signal.aborted) setDrawingChoices({ status: "error", message: caught instanceof Error ? caught.message : "製造圖載入失敗。" }); });
    return () => controller.abort();
  }, [content, drawingChoiceRetry, rootCode, scope]);

  const preview = useMemo<Preview | null>(() => {
    if (scope === "new_root") return newPreviewState.status === "ready" && newPreviewState.data.content === resolvedContent
      && (resolvedContent === "part" || newPreviewState.data.purposeCode === resolvedPurposeCode) ? newPreviewState.data : null;
    if (policyState.status !== "ready" || policyState.data.root?.rootCode !== rootCode) return null;
    const policy = policyState.data;
    const drawing = resolvedPurposeCode === "R" ? policy.nextNumbers?.drawingR : policy.nextNumbers?.drawingM;
    return {
      estimated: true,
      observedAt: new Date().toISOString(),
      content: resolvedContent,
      purposeCode: hasDrawing ? resolvedPurposeCode : null,
      root: policy.root?.rootCode || rootCode,
      part: hasPart ? policy.nextNumbers?.part : null,
      drawing: hasDrawing ? drawing : null,
    };
  }, [hasDrawing, hasPart, newPreviewState, policyState, resolvedContent, resolvedPurposeCode, rootCode, scope]);

  const policy = policyState.status === "ready" && policyState.data.root?.rootCode === rootCode ? policyState.data : null;
  const previewLoading = scope === "new_root" ? newPreviewState.status === "loading" : policyState.status === "loading";
  const previewError = scope === "new_root"
    ? newPreviewState.status === "error" ? newPreviewState.message : ""
    : policyState.status === "error" ? policyState.message : "";
  const showExistingPolicyState = scope === "existing_root" && (
    Boolean(policy?.reasonRequired)
    || Boolean(policy?.locked)
    || policyState.status === "loading"
    || policyState.status === "error"
  );

  function clearFieldError(key: FieldKey) {
    setFieldErrors((current) => current[key] ? { ...current, [key]: undefined } : current);
    setError("");
  }

  function chooseScope(next: CreateScope) {
    setDrawingChoice({ rootCode: "", drawingNumber: "" });
    setScope(next);
    if (next === "new_root") {
      setRootCode("");
      setRootName("");
      setRootQuery("");

    }
    setFieldErrors({});
    setError("");
  }

  function chooseContent(next: CreateContent) {
    setDrawingChoice({ rootCode: "", drawingNumber: "" });
    setContent(next);
    setFieldErrors({});
    setError("");
  }

  function chooseRoot(item: RootResult) {
    setAppendReason(""); setReferencePurpose("");
    setDrawingChoice({ rootCode: "", drawingNumber: "" });
    setRootCode(item.rootCode);
    setRootName(item.displayName);
    setRootQuery(item.rootCode);
    setRootResults([]);
    clearFieldError("rootCode");
  }

  // Validation, field markers and the assistant share the same conditional requirements.
  const requirements: {
    id: FieldKey; label: string; value: string; message: string; ref: RefObject<HTMLInputElement | null>;
  }[] = [];
  if (scope === "existing_root") {
    requirements.push({ id: "rootCode", label: "圖料根號", value: rootCode, message: "請選擇圖料根號。", ref: rootInputRef });
  }
  if (canShowDetails && hasDrawing && resolvedPurposeCode === "R") {
    requirements.push({ id: "referencePurpose", label: "參考圖用途", value: referencePurpose, message: "請填寫參考圖用途。", ref: referencePurposeRef });
  }
  if (scope === "existing_root" && policy?.reasonRequired) {
    requirements.push({ id: "appendReason", label: "追加原因", value: appendReason, message: "請填寫追加原因。", ref: appendReasonRef });
  }
  if (scope === "new_root") {
    requirements.push(
      { id: "primaryNoun", label: "主要名詞", value: primaryNoun, message: "請輸入主要名詞。", ref: primaryNounRef },
      { id: "confirmedName", label: "決定品名", value: confirmedName, message: "請套用或輸入確認品名。", ref: confirmedNameRef },
    );
  }
  const [form, setForm] = useState<HTMLFormElement | null>(null);
  const actionable = canCreate && !result && !busy && !attempt && !tracking && !paused && !localDraft.invalidated
    && (scope === "new_root" || !rootCode || (policy && !policy.locked));
  const tasks = actionable ? requirements.filter(field => field.id !== "rootCode" || !initialRoot).map(({ id, label, value, ref }) => ({
    id, label, completed: Boolean(value.trim()), error: Boolean(fieldErrors[id]),
    locate() {
      ref.current?.focus({ preventScroll: true });
      ref.current?.scrollIntoView({ block: "center", inline: "nearest" });
    },
  })) : [];
  const extra = useExtraInfo(form, tasks.length > 0 && tasks.every(task => task.completed), "[data-extra-info]");
  function marker(id: FieldKey) {
    const task = tasks.find(item => item.id === id);
    return task ? task.error ? "error" : task.completed ? "complete" : "pending" : undefined;
  }

  function validateFields() {
    const next: Partial<Record<FieldKey, string>> = {};
    const missing = requirements.filter(field => !field.value.trim());
    for (const field of missing) next[field.id] = field.message;
    setFieldErrors(next);
    if (missing.length) window.setTimeout(() => missing[0].ref.current?.focus(), 0);
    return missing.length === 0;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    if (localDraft.invalidated || !localDraft.isCurrent()) {
      setError("登入身分已變更，請先恢復原身分再核對此操作。"); return;
    }
    setError("");
    if (!attempt && !canCreate) { setError("目前無法建立編號，請確認權限。"); return; }
    let command = attempt;
    if (!command) {
      if (localDraft.invalidated || !validateFields()) return;
      if (scope === "existing_root" && policyState.status !== "ready") {
        setError(policyState.status === "error" ? policyState.message : "追加限制尚未載入完成，請稍候再試。"); return;
      }
      const normalized = normalizeCreateIntent(intent);
      const errors = validateCreateIntent(normalized);
      if (errors.length) { setError(errors[0]); return; }
      if (policy?.locked || policy?.profileBlocked) { setError("此圖料根號目前不可追加。"); return; }
      const request = intentToRequest(normalized);
      if (!localDraft.owner) { setError("尚未確認本人，尚未送出。"); return; }
      sending.current = true;
      setBusy(true);
      try {
        const body = JSON.stringify(request.body);
        const slot = await numberingSlot(localDraft.owner, request.endpoint, body);
        const reservation = tracking?.slot === slot ? {key:tracking.key, uncertain:true}
          : await reserveNumbering(slot, () => mounted.current && localDraft.isCurrent());
        command = { ...reservation, slot, endpoint: request.endpoint, body, intent: normalized };
      } catch {
        sending.current = false; setBusy(false);
        setError("無法確認本人或保留追蹤碼，尚未送出。請確認登入和瀏覽器儲存空間。"); return;
      }
      setAttempt(command);
    }
    sending.current = true;
    setBusy(true);
    try {
      if (!mounted.current || !localDraft.isCurrent()) {
        if (!command.uncertain) forgetNumbering(command.slot, command.key);
        return;
      }
      if (!command.uncertain && writesPaused()) {
        forgetNumbering(command.slot, command.key);
        setAttempt(null); setError("系統更新中，尚未送出。請保留此頁。"); return;
      }
      const headers = new Headers({ "content-type": "application/json", "Idempotency-Key": command.key });
      if (command.uncertain) headers.set("x-pdm-numbering-endpoint", command.endpoint);
      const response = await fetch(command.uncertain ? "/api/numbering/receipt" : command.endpoint, {
        method: "POST", headers, body: command.body, signal: AbortSignal.timeout(30_000)
      }, { businessMutation: !command.uncertain });
      const body = await response.json().catch(() => null) as CreateResult | null;
      if (!response.ok) {
        // A later refusal cannot establish that an earlier timed-out write did not commit.
        if (command.uncertain || response.status >= 500 || response.status === 408 || !body) {
          setAttempt({ ...command, uncertain: true });
          setError("儲存結果仍待確認，請勿重複送出。追蹤碼 " + command.key);
          return;
        }
        else { forgetNumbering(command.slot, command.key); setAttempt(null); }
        setError(normalizeCreateError(response.status, body).message); return;
      }
      if (!body || !body.root?.rootCode || (!body.partNumber?.partNumber && !body.drawingNumber?.drawingNumber)) {
        setAttempt({ ...command, uncertain: true });
        setError("建立結果尚未確認；請重試核對原操作。"); return;
      }
      if (!mounted.current || !localDraft.isCurrent()) {
        setAttempt({ ...command, uncertain: true });
        setError("登入身分已變更，請先恢復原身分再核對此操作。"); return;
      }
      forgetNumbering(command.slot, command.key);
      localDraft.clear();
      setResult(body); setResultIntent(command.intent); setAttempt(null);
      router.push(createResultDestination(command.intent, body, safeReturn));
    } catch {
      setAttempt({ ...command, uncertain: true });
      setError("儲存結果仍待確認，請勿重複送出。追蹤碼 " + command.key);
    } finally { sending.current = false; setBusy(false); }
  }

  if (result && resultIntent) {
    return <section className="canonical-create-result" aria-live="polite">
      <h2>編號已建立</h2>
      <p>{result.root?.rootCode || ""}{result.partNumber?.partNumber ? ` · ${result.partNumber.partNumber}` : ""}{result.drawingNumber?.drawingNumber ? ` · ${result.drawingNumber.drawingNumber}` : ""}</p>
      <div className="canonical-create-actions">
        <a className="primary-button" href={createResultDestination(resultIntent, result, safeReturn)}>開啟建立結果</a>
        <a className="secondary-button" href={safeReturn}>返回</a>
      </div>
    </section>;
  }

  return <main className={`${styles.page} canonical-create-page${scope === "existing_root" ? " is-existing-root" : ""}`}>
    <header className="canonical-create-header">
      <h1>{initialGoal === "guided" ? "建新料件及編號" : "建立編號"}</h1>
      {!initialRoot ? <p className={styles.existingRootGuide}>已有圖號要新增料號？<a href="/numbering/drawings">前往圖號工作台的「圖料關聯」</a></p> : null}
    </header>

    {localDraft.feedback}
    {localDraft.owner && !attempt && tracking && <p role="status">相同內容有待確認的建立結果，請核對原操作。追蹤碼 {tracking.key}</p>}
    <form ref={setForm} className={`canonical-create-form${scope === "existing_root" ? " is-existing-root" : ""}`} onSubmit={(event) => void submit(event)} noValidate>
      <fieldset className={styles.fields} disabled={busy || Boolean(attempt) || localDraft.invalidated}>
        <section className={styles.group} aria-labelledby={`${inputId}-setup-heading`}>
          <div className={styles.stepHeading}>
            <h2 id={`${inputId}-setup-heading`}>Step 1：決定建立的編號</h2>
          </div>

          {scope === "existing_root" ? <section className="canonical-create-section canonical-create-existing-root">
            <label htmlFor={rootSearchId}>圖料根號{initialRoot ? "（目前根號）" : ""}</label>
            {initialRoot ? <div className="canonical-create-readonly"><strong>{rootCode}</strong><span>{rootName || "取得品名中…"}</span></div> : <>
              <input
                ref={rootInputRef} data-task-field={marker("rootCode")} aria-required="true"
                id={rootSearchId}
                value={rootCode || rootQuery}
                onChange={(event) => {
                  setRootCode("");
                  setRootName("");
                  setRootQuery(event.target.value);
                  clearFieldError("rootCode");
                }}
                placeholder="輸入根號或品名"
                autoComplete="off"
                aria-invalid={Boolean(fieldErrors.rootCode)}
                aria-describedby={describedBy(`${rootSearchId}-error`, fieldErrors.rootCode)}
              />
              <InlineError id={`${rootSearchId}-error`} message={fieldErrors.rootCode} />
              {rootSearchState.status === "loading" ? <p className="canonical-create-help"><LoadingIndicator>搜尋中…</LoadingIndicator></p> : null}
              {rootSearchState.status === "error" ? <p className="canonical-create-inline-state" role="alert">{rootSearchState.message}<button type="button" className="link-button" onClick={() => setRootSearchRetry((value) => value + 1)}>重試</button></p> : null}
              {rootResults.length ? <ul className="canonical-create-results">{rootResults.map((item) => <li key={item.entityId}><button type="button" onClick={() => chooseRoot(item)}><strong>{item.rootCode}</strong><span>{item.displayName || ""}</span></button></li>)}</ul> : null}
              {rootSearchState.status === "ready" && !rootResults.length ? <p className="canonical-create-help">找不到符合的圖料根號。</p> : null}
            </>}
          </section> : null}

          {canShowDetails ? <>
            {scope === "existing_root" ? <fieldset className="canonical-create-existing-content">
              <legend>建立內容</legend>
              <div className="canonical-create-choice-row">
                <label><input type="radio" name="content" checked={content === "part"} onChange={() => chooseContent("part")} /> 料號</label>
                <label><input type="radio" name="content" checked={content === "drawing"} onChange={() => chooseContent("drawing")} /> 圖號</label>
                <label><input type="radio" name="content" checked={content === "drawing_part"} onChange={() => chooseContent("drawing_part")} /> 圖號與料號</label>
              </div>
            </fieldset> : null}

            {scope === "new_root" ? <section className="canonical-create-section">
              <div className="canonical-create-grid canonical-create-part-fields">
                <label htmlFor={`${inputId}-item-kind`}><span>料件類型</span><select id={`${inputId}-item-kind`} aria-label="料件類型" value={itemKind} onChange={(event) => {
                  const next = event.target.value as CanonicalNumberingItemKind;
                  setItemKind(next);
                  setIncludeReferenceDrawing(false);
                  setReferencePurpose("");
                  clearFieldError("referencePurpose");
                }}>{CANONICAL_NUMBERING_ITEM_KIND_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
                {itemKind === "manufactured" ? <fieldset className="canonical-create-existing-content"><legend>是否要建料號<NumberingFieldHelp label="是否要建料號">要把這個料件列入物料清單（BOM）、開試製單或領料時，選「是」。目前只要畫圖，選「否」。<br /><strong>未來還可以在這張圖新增料號。</strong><br />最晚須於圖面正式版發行前領取料號。</NumberingFieldHelp></legend><div className="canonical-create-choice-row">
                  <label><input type="radio" name="includePart" checked={includePart} onChange={() => setIncludePart(true)} /> 是</label>
                  <label><input type="radio" name="includePart" checked={!includePart} onChange={() => setIncludePart(false)} /> 否</label>
                </div></fieldset> : null}
                {itemKind === "purchased" ? <fieldset className="canonical-create-existing-content"><legend>需要參考圖<NumberingFieldHelp label="需要參考圖">需要保留供應商規格、尺寸或安裝資料，作為採購與驗收對照時，選「是」建立參考圖（R）；只需要建立料號時選「否」。</NumberingFieldHelp></legend><div className="canonical-create-choice-row">
                  <label><input type="radio" name="includeReferenceDrawing" checked={includeReferenceDrawing} onChange={() => {
                    setIncludeReferenceDrawing(true);
                    clearFieldError("referencePurpose");
                  }} /> 是</label>
                  <label><input type="radio" name="includeReferenceDrawing" checked={!includeReferenceDrawing} onChange={() => {
                    setIncludeReferenceDrawing(false);
                    setReferencePurpose("");
                    clearFieldError("referencePurpose");
                  }} /> 否</label>
                </div></fieldset> : null}

              </div>
            </section> : null}

            {hasDrawing && (scope === "existing_root" || resolvedPurposeCode === "R") ? <section className={`canonical-create-section canonical-create-drawing-fields${scope === "existing_root" ? " canonical-create-existing-fields" : ""}`}>
              {scope === "existing_root" ? <label><span>圖面用途</span><select aria-label="圖面用途" value={purposeCode} onChange={(event) => { setPurposeCode(event.target.value as CreatePurposeCode); clearFieldError("referencePurpose"); }}><option value="M">製造圖 M</option><option value="R">參考圖 R</option></select></label> : null}
              {resolvedPurposeCode === "R" ? <label><span>參考圖用途</span><input ref={referencePurposeRef} data-task-field={marker("referencePurpose")} value={referencePurpose} onChange={(event) => { setReferencePurpose(event.target.value); clearFieldError("referencePurpose"); }} maxLength={300} required aria-invalid={Boolean(fieldErrors.referencePurpose)} aria-describedby={describedBy(`${inputId}-reference-error`, fieldErrors.referencePurpose)} /><InlineError id={`${inputId}-reference-error`} message={fieldErrors.referencePurpose} /></label> : null}
            </section> : null}

            {scope === "existing_root" && content === "part" ? <section className="canonical-create-section">
              <label htmlFor={`${inputId}-manufacturing-drawing`}><span>製造圖（選填）</span><select id={`${inputId}-manufacturing-drawing`} aria-label="製造圖（選填）" data-extra-info="" value={selectedDrawing} disabled={drawingChoices.status !== "ready"} onChange={event => setDrawingChoice({ rootCode, drawingNumber: event.target.value })}>
                <option value="">不連結製造圖</option>
                {drawingChoices.status === "ready" && drawingChoices.data.rootCode === rootCode ? drawingChoices.data.drawings.map(drawing => <option key={drawing.drawingNumber} value={drawing.drawingNumber}>{drawing.drawingNumber}</option>) : null}
              </select></label>
              {drawingChoices.status === "loading" ? <p role="status">載入製造圖中…</p> : null}
              {drawingChoices.status === "error" ? <p role="alert">{drawingChoices.message}<button type="button" className="link-button" onClick={() => setDrawingChoiceRetry(value => value + 1)}>重試</button></p> : null}
            </section> : null}

            {showExistingPolicyState ? <section className="canonical-create-section canonical-create-existing-policy">
              {policy?.reasonRequired ? <label><span>追加原因</span><input ref={appendReasonRef} data-task-field={marker("appendReason")} value={appendReason} onChange={(event) => { setAppendReason(event.target.value); clearFieldError("appendReason"); }} maxLength={300} required aria-invalid={Boolean(fieldErrors.appendReason)} aria-describedby={describedBy(`${inputId}-append-error`, fieldErrors.appendReason)} /><InlineError id={`${inputId}-append-error`} message={fieldErrors.appendReason} /></label> : null}
              {policy?.locked ? <p className="canonical-create-error" role="alert">此圖料根號已鎖定，無法追加。</p> : null}
              {policyState.status === "loading" ? <p className="canonical-create-help"><LoadingIndicator>正在取得追加限制…</LoadingIndicator></p> : null}
              {policyState.status === "error" ? <p className="canonical-create-inline-state" role="alert">{policyState.message}<button type="button" className="link-button" onClick={() => setPolicyRetry((value) => value + 1)}>重試</button></p> : null}
            </section> : null}
          </> : null}

          {canShowDetails ? <section className={`${styles.summary} canonical-create-section canonical-create-preview${scope === "existing_root" ? " canonical-create-existing-summary" : ""}`} aria-labelledby={`${inputId}-preview-heading`} aria-live="polite">
            <div className="canonical-create-section-heading"><h2 id={`${inputId}-preview-heading`}>將建立的編號</h2><span>{previewLoading ? "取得中…" : scope === "existing_root" ? "提交時正式配置" : "預估編號，建立時配發"}</span></div>
            {preview ? <div className="canonical-create-number-list">{preview.nextNumbers?.root || preview.root ? <span>圖料根號 <strong>{preview.nextNumbers?.root || preview.root}</strong></span> : null}{preview.nextNumbers?.part || preview.part ? <span>料號 <strong>{preview.nextNumbers?.part || preview.part}</strong></span> : null}{preview.nextNumbers?.drawing || preview.drawing ? <span>圖號 <strong>{preview.nextNumbers?.drawing || preview.drawing}</strong></span> : null}</div> : previewError ? <p className="canonical-create-inline-state is-error">{previewError}<button type="button" className="link-button" onClick={() => scope === "new_root" ? setPreviewRetry((value) => value + 1) : setPolicyRetry((value) => value + 1)}>重試</button></p> : <p className="canonical-create-help"><LoadingIndicator>正在準備預估結果。</LoadingIndicator></p>}
            {selectedDrawing ? <p className={styles.summaryNote}>將連結：<strong>{selectedDrawing}</strong></p> : null}
          </section> : null}
        </section>

        {scope === "new_root" ? <section className={`${styles.group} canonical-create-section canonical-create-naming`} aria-labelledby={`${inputId}-name-heading`}>
          <div className="canonical-create-section-heading">
            <h2 id={`${inputId}-name-heading`}>Step 2：決定品名及特性</h2>
          </div>
          <div className="canonical-create-grid">
            <label>
              <span>主要名詞</span>
              <input ref={primaryNounRef} data-task-field={marker("primaryNoun")} value={primaryNoun} onChange={(event) => { setPrimaryNoun(event.target.value); clearFieldError("primaryNoun"); }} maxLength={120} required placeholder="例如：馬達、固定座" aria-invalid={Boolean(fieldErrors.primaryNoun)} aria-describedby={describedBy(`${inputId}-primary-error`, fieldErrors.primaryNoun)} />
              <InlineError id={`${inputId}-primary-error`} message={fieldErrors.primaryNoun} />
            </label>
            {itemKind === "purchased" ? <>
              <label><span>品牌（選填）</span><input data-extra-info="" value={nameBrand} onChange={(event) => setNameBrand(event.target.value)} maxLength={80} /></label>
              <label><span>規格／型號（選填）</span><input data-extra-info="" value={customSpecification} onChange={(event) => setCustomSpecification(event.target.value)} maxLength={120} /></label>
            </> : <>
              <label><span>規格／特性（選填）</span><input data-extra-info="" value={customSpecification} onChange={(event) => setCustomSpecification(event.target.value)} maxLength={120} /></label>
              <label htmlFor={`${inputId}-name-suffix`}><span>品名尾碼（選填）<NumberingFieldHelp label="品名尾碼">加在品名最後，用來區分料件。</NumberingFieldHelp></span><input id={`${inputId}-name-suffix`} data-extra-info="" value={nameSerialIdentifier} onChange={(event) => setNameSerialIdentifier(event.target.value)} maxLength={80} /></label>
            </>}
          </div>
          <div className={styles.seriesGroup}>
            <div className={styles.seriesHeading}>
              <label htmlFor={`${inputId}-series`}>系列代號（選填）</label>
              <label className={styles.sharedPart}>
                <input type="checkbox" checked={isUniversal} onChange={event => setIsUniversal(event.target.checked)} />
                共用件
              </label>
            </div>
            <div className={styles.seriesInput}>
              <input id={`${inputId}-series`} list={seriesListId} data-extra-info="" value={activeSeriesCode} disabled={Boolean(seriesLockReason)}
                placeholder={seriesLockReason} onChange={event => setSeriesCode(event.target.value)} maxLength={80} autoComplete="off" />
              {seriesLockReason ? <LockKeyhole size={16} aria-hidden="true" /> : null}
              {!seriesLockReason && seriesState.status === "error" ? <button type="button" className="link-button" title={seriesState.message}
                aria-label="重試載入既有系列代號，仍可直接輸入" onClick={() => setSeriesRetry(value => value + 1)}>重試</button> : null}
            </div>
            <datalist id={seriesListId}>{seriesState.status === "ready" ? seriesState.data.map(option => <option key={option} value={option} />) : null}</datalist>
          </div>
          <div className={styles.nameConfirmation}>
            <div className="canonical-create-suggestion">
              <div className="canonical-create-suggestion-main">
                <div className="canonical-create-suggestion-value"><span>系統建議品名</span><strong>{suggestedName || ""}</strong></div>
              </div>
              <button type="button" className="secondary-button" disabled={!suggestedName} onClick={() => { setConfirmedName(suggestedName); clearFieldError("confirmedName"); }}>{nameDiffersFromSuggestion ? "更新為建議品名" : "套用此品名"}</button>
            </div>
            <label className="canonical-create-confirmed-name">
              <span>決定品名{nameDiffersFromSuggestion ? <small className={styles.nameDifference} role="status">與目前建議不同</small> : null}</span>
              <input ref={confirmedNameRef} data-task-field={marker("confirmedName")} value={confirmedName} onChange={(event) => { setConfirmedName(event.target.value); clearFieldError("confirmedName"); }} maxLength={300} required aria-invalid={Boolean(fieldErrors.confirmedName)} aria-describedby={describedBy(`${inputId}-confirmed-error`, fieldErrors.confirmedName)} />
              <InlineError id={`${inputId}-confirmed-error`} message={fieldErrors.confirmedName} />
            </label>
          </div>
        </section> : null}

      </fieldset>

      {error ? <p className="canonical-create-error" role="alert">{error}</p> : null}
      <footer className="canonical-create-footer">
        <a className="secondary-button" href={safeReturn} onClick={event => {
          if (attempt) { event.preventDefault(); setError("請先重試核對原操作結果，避免重複領號。"); }
          else if (!canLeave()) event.preventDefault();
        }}>取消</a>
        <button className="primary-button" type="submit" disabled={busy || (!attempt && (paused || !canCreate || !canShowDetails || Boolean(policy?.locked) || localDraft.invalidated || (scope === "existing_root" && !policy)))}>{busy ? <LoadingIndicator>建立中…</LoadingIndicator> : attempt || tracking ? "核對原操作結果" : "建立"}</button>
      </footer>
    </form>
    <TaskAssistant items={tasks} hasExtraInfo={extra} />
  </main>;
}
