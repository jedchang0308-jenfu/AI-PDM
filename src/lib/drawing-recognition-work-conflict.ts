/** Same literal-value comparison in browser preview and the owner transaction. */
export function hasHandoffWorkConflict(formalValue: string | null, workValue: string | null, incomingValue: string | null) {
  return workValue !== formalValue && workValue !== incomingValue;
}
