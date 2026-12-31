import { mergeWorkbenchFields } from "@/lib/workbench-draft-merge";

export type PartMatrixPayload = {
  partName: string;
  itemKind: "purchased" | "manufactured";
  customSpecification: string | null;
  isUniversal: boolean;
  materialCode: string | null;
  materialLabel: string | null;
  colorCode: string | null;
  colorLabel: string | null;
  surfaceTreatment: string | null;
  variantNote: string | null;
};

export type PartMatrixRowKey = keyof PartMatrixPayload;

export type PartMaintenanceTab = "data" | "maintenance";

export const PART_MAINTENANCE_TABS: ReadonlyArray<{ value: PartMaintenanceTab; label: string }> = [
  { value: "data", label: "資料" },
  { value: "maintenance", label: "維護" }
];

export function normalizePartMaintenanceTab(value: unknown): PartMaintenanceTab {
  return value === "maintenance" ? value : "data";
}

export const PART_MATRIX_AUTOSAVE_IDLE_MS = 800;
export const PART_MATRIX_MAX_CONCURRENCY = 3;

export const PART_MATRIX_ROW_REGISTRY: ReadonlyArray<{
  key: PartMatrixRowKey;
  label: string;
  control: "text" | "select" | "checkbox" | "textarea" | "pair";
}> = [
  { key: "partName", label: "品名", control: "text" },
  { key: "itemKind", label: "料件類型", control: "select" },
  { key: "customSpecification", label: "規格／特性", control: "text" },
  { key: "materialLabel", label: "材質", control: "pair" },
  { key: "colorLabel", label: "顏色", control: "pair" },
  { key: "surfaceTreatment", label: "表面處理", control: "text" },
  { key: "isUniversal", label: "共用件", control: "checkbox" },
  { key: "variantNote", label: "變體備註", control: "textarea" }
];

export function normalizeMatrixText(value: unknown) {
  return typeof value === "string" ? value.trim() || null : null;
}

export function matrixPayloadValue(payload: PartMatrixPayload, key: PartMatrixRowKey) {
  if (key === "materialLabel") return payload.materialLabel ? `${payload.materialCode ? `${payload.materialCode} · ` : ""}${payload.materialLabel}` : "";
  if (key === "colorLabel") return payload.colorLabel ? `${payload.colorCode ? `${payload.colorCode} · ` : ""}${payload.colorLabel}` : "";
  const value = payload[key];
  return typeof value === "boolean" ? (value ? "true" : "false") : value ?? "";
}

// A label and its catalog code represent one editable cell.
export function matrixFieldPatch(payload: PartMatrixPayload, key: PartMatrixRowKey): Partial<PartMatrixPayload> {
  if (key === "materialLabel") return { materialLabel: payload.materialLabel, materialCode: payload.materialCode };
  if (key === "colorLabel") return { colorLabel: payload.colorLabel, colorCode: payload.colorCode };
  return { [key]: payload[key] };
}

export function mergeMatrixDraft(base: PartMatrixPayload, latest: PartMatrixPayload, local: PartMatrixPayload) {
  const fields = (value: PartMatrixPayload) => Object.fromEntries(
    PART_MATRIX_ROW_REGISTRY.map(({key}) => [key, matrixFieldPatch(value, key)])
  );
  const {merged, conflicts} = mergeWorkbenchFields(fields(base), fields(latest), fields(local));
  const payload: PartMatrixPayload = Object.assign({ ...latest }, ...Object.values(merged));
  return { payload, conflicts: conflicts.map(field => field.key as PartMatrixRowKey) };
}

export function matrixPayloadEqual(left: PartMatrixPayload, right: PartMatrixPayload) {
  return (left === right && left != null) || PART_MATRIX_ROW_REGISTRY.every((row) => matrixPayloadValue(left, row.key) === matrixPayloadValue(right, row.key));
}

export function matrixRowDiffers(columns: Array<{ payload: PartMatrixPayload }>, key: PartMatrixRowKey) {
  const first = columns.length && matrixPayloadValue(columns[0].payload, key);
  return columns.some((column, index) => index > 0 && matrixPayloadValue(column.payload, key) !== first);
}

/** Autosave compares with the last persisted work, including a revert to formal values. */
export function matrixPayloadNeedsSave(draft: PartMatrixPayload, persisted: PartMatrixPayload) {
  return !matrixPayloadEqual(draft, persisted);
}

/** Accept server normalization unless the user typed newer input while saving. */
export function matrixDraftAfterSave(local: PartMatrixPayload | undefined,
  submitted: PartMatrixPayload, persisted: PartMatrixPayload): PartMatrixPayload {
  return { ...(local && matrixPayloadNeedsSave(local, submitted) ? local : persisted) };
}
