/** Exact positive decimal strings; quantities never pass through floating point. */
export function normalizeAssemblyQuantity(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== "string" || value.length > 80 || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(value)) throw new Error("ASSEMBLY_QUANTITY_INVALID");
  const [whole, fraction = ""] = value.split(".");
  const normalizedFraction = fraction.replace(/0+$/u, "");
  const result = normalizedFraction ? `${whole}.${normalizedFraction}` : whole;
  if (!/[1-9]/u.test(result)) throw new Error("ASSEMBLY_QUANTITY_INVALID");
  return result;
}
export function addAssemblyQuantities(left: string, right: string): string {
  const [lw, lf = ""] = left.split("."), [rw, rf = ""] = right.split(".");
  const scale = Math.max(lf.length, rf.length);
  const total = (BigInt(lw + lf.padEnd(scale, "0")) + BigInt(rw + rf.padEnd(scale, "0"))).toString().padStart(scale + 1, "0");
  return normalizeAssemblyQuantity(scale ? `${total.slice(0, -scale)}.${total.slice(-scale)}` : total)!;
}
