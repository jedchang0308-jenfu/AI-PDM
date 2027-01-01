/** Shared conservative pairing for PDF text and raster OCR (top-left coordinates). */
export type DrawingTextBox = { x: number; y: number; width: number; height: number };

export function selectDrawingLabelValue<T extends DrawingTextBox>(label: DrawingTextBox, values: T[], labels: DrawingTextBox[]): T | undefined {
  const height = Math.max(1, label.height);
  let rightBoundary = Infinity, bottomBoundary = Infinity;
  for (const other of labels) {
    if (other === label) continue;
    if (other.x > label.x && Math.abs(other.y - label.y) <= height) rightBoundary = Math.min(rightBoundary, other.x);
    if (other.y > label.y + height && Math.abs(other.x - label.x) <= height * 1.5) bottomBoundary = Math.min(bottomBoundary, other.y);
  }
  const candidates = values.flatMap(value => {
    const tolerance = Math.max(height, value.height, 1);
    const rowGap = value.x - (label.x + label.width);
    const belowGap = value.y - (label.y + label.height);
    const sameRow = Math.abs(value.y - label.y) <= tolerance * .5
      // Small title-block labels and larger, centred values can be separated
      // by several character heights. The next label still bounds the cell.
      && rowGap >= -tolerance * .25 && rowGap <= tolerance * 6;
    const below = belowGap >= -tolerance * .25 && belowGap <= tolerance * 1.5
      && Math.abs(value.x - label.x) <= tolerance * 1.5;
    if ((!sameRow && !below) || value.x + value.width > rightBoundary || value.y + value.height > bottomBoundary) return [];
    const distance = sameRow ? Math.max(0, rowGap) + Math.abs(value.y - label.y)
      : Math.max(0, belowGap) + Math.abs(value.x - label.x);
    return [{ value, distance: distance / tolerance }];
  }).sort((left, right) => left.distance - right.distance);
  // Ambiguous spatial matches stay unassigned; never guess from the value's meaning.
  if (candidates[1] && candidates[1].distance - candidates[0].distance < 1) return undefined;
  return candidates[0]?.value;
}
