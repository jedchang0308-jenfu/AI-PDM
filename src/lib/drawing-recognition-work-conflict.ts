/** DEV-137 §3.4. A removed suggestion never means "erase the part". */
export function handoffDecision(formal: string | null, work: string | null, incoming: string | null, manuallyCleared = false) {
  if (!incoming?.trim() || work === incoming) return "skip";
  return formal || work || manuallyCleared ? "preserve" : "fill";
}

export const handoffKeys = {
  material: ["materialLabel", "materialCode"],
  color: ["colorLabel", "colorCode"],
  surface_finish: ["surfaceTreatment"],
  variant_note: ["variantNote"]
} as const;
export type ClearedFields = Partial<Record<keyof typeof handoffKeys, true>>;

/** Derived exclusively from saved values. Carry a cleared draft through unrelated edits. */
export function trackClearedFields(before: Record<string, unknown>, after: Record<string, unknown>, previous?: ClearedFields) {
  const cleared: ClearedFields = {};
  for (const field of Object.keys(handoffKeys) as Array<keyof typeof handoffKeys>) {
    const keys = handoffKeys[field];
    if (!keys.some(key => after[key]) && (previous?.[field] || keys.some(key => before[key]))) cleared[field] = true;
  }
  return Object.keys(cleared).length ? cleared : undefined;
}
