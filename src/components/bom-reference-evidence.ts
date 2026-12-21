export type BomReferenceEvidence = { matchBasis?: string; sourceKind?: string };

export function bomReferenceLabel(evidence?: BomReferenceEvidence | null) {
  if (evidence?.matchBasis !== "confirmed_reference") return "";
  switch (evidence.sourceKind) {
    case "part_attachment": return "料號附件";
    case "shared_model": return "共用模型";
    case "drawing": return "圖號製造關聯";
    default: return "已確認的圖檔引用";
  }
}
