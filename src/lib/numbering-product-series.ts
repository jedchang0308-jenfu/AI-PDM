export function normalizeProductSeries(value: string | null | undefined) {
  return value?.trim() ?? "";
}

export function productSeriesFromCoreName(coreName: string) {
  const normalized = coreName.trim();
  if (!normalized) return "";
  return normalized.split("_", 1)[0]?.trim() ?? "";
}

export function productSeriesOptionsFromCoreNames(coreNames: string[]) {
  const series = new Set(coreNames.map(productSeriesFromCoreName).filter(Boolean));
  return [...series].sort(new Intl.Collator("zh-Hant", { numeric: true, sensitivity: "base" }).compare);
}
