export type RevisionLifecycleStage = "rd_workspace" | "release_area" | "design_change_workspace";
export type RevisionKind = "major" | "minor";

export type RevisionHistorySource = {
  revision: string;
  status?: string | null;
  releasedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type ParsedRevision = {
  code: string;
  kind: RevisionKind;
  major: number;
  minor: number | null;
};

const majorRevisionPattern = /^[1-9]\d*$/u;
const minorRevisionPattern = /^(0|[1-9]\d*)\.([1-9]\d*)$/u;
const legacyAlphaRevisionPattern = /^[A-Z]$/u;

export function normalizeRevisionCode(value: string | null | undefined) {
  return String(value ?? "").trim().replace(/\s+/gu, "");
}

export function parseRevisionCode(value: string | null | undefined, options: { allowLegacy?: boolean } = {}): ParsedRevision | null {
  let code = normalizeRevisionCode(value);
  if (!code) return null;

  if (options.allowLegacy && /^v\d/iu.test(code)) {
    code = code.slice(1);
  }

  if (options.allowLegacy && legacyAlphaRevisionPattern.test(code.toUpperCase())) {
    const major = code.toUpperCase().charCodeAt(0) - 64;
    return { code: String(major), kind: "major", major, minor: null };
  }

  if (majorRevisionPattern.test(code)) {
    return { code, kind: "major", major: Number(code), minor: null };
  }

  const minorMatch = code.match(minorRevisionPattern);
  if (minorMatch) {
    return {
      code,
      kind: "minor",
      major: Number(minorMatch[1]),
      minor: Number(minorMatch[2])
    };
  }

  return null;
}

export function validateRevisionCode(
  value: string | null | undefined,
  options: { lifecycleStage?: RevisionLifecycleStage; required?: boolean } = {}
) {
  const code = normalizeRevisionCode(value);
  if (!code) return options.required === false ? null : "REVISION_REQUIRED";
  if (/^v/iu.test(code)) return "REVISION_V_PREFIX_NOT_ALLOWED";
  if (/[A-Za-z]/u.test(code)) return "REVISION_MUST_BE_NUMERIC";

  const parsed = parseRevisionCode(code);
  if (!parsed) return "REVISION_FORMAT_INVALID";
  if (options.lifecycleStage === "release_area" && parsed.kind !== "major") return "REVISION_RELEASE_REQUIRES_MAJOR";
  if ((options.lifecycleStage === "rd_workspace" || options.lifecycleStage === "design_change_workspace") && parsed.kind !== "minor") {
    return "REVISION_WORKSPACE_REQUIRES_MINOR";
  }

  return null;
}

export function isValidRevisionCode(value: string | null | undefined, options: { lifecycleStage?: RevisionLifecycleStage } = {}) {
  return validateRevisionCode(value, options) === null;
}

export function compareRevisionCodes(left: string | null | undefined, right: string | null | undefined, options: { allowLegacy?: boolean } = {}) {
  const leftRevision = parseRevisionCode(left, options);
  const rightRevision = parseRevisionCode(right, options);
  if (!leftRevision || !rightRevision) {
    throw new Error(`版次格式無法比較：${normalizeRevisionCode(left) || "-"} / ${normalizeRevisionCode(right) || "-"}。請通知 Admin 修正版本資料後再處理。`);
  }
  if (leftRevision.major !== rightRevision.major) return leftRevision.major - rightRevision.major;
  return (leftRevision.minor ?? 0) - (rightRevision.minor ?? 0);
}

export function suggestRevisionCode(revisions: RevisionHistorySource[], lifecycleStage: RevisionLifecycleStage = "release_area") {
  let major = 0;
  const minors = new Map<number, number>();
  for (const row of revisions) {
    const parsed = parseRevisionCode(row.revision, { allowLegacy: true });
    if (!parsed) continue;
    if (parsed.kind === "major") {
      if (row.status === "Released") major = Math.max(major, parsed.major);
    } else if (lifecycleStage !== "release_area") {
      minors.set(parsed.major, Math.max(minors.get(parsed.major) ?? 0, parsed.minor ?? 0));
    }
  }
  if (lifecycleStage === "release_area") return String(major + 1);
  return `${major}.${(minors.get(major) ?? 0) + 1}`;
}

export function revisionValidationMessage(code: string) {
  switch (code) {
    case "REVISION_REQUIRED":
      return "版次為必填。";
    case "REVISION_V_PREFIX_NOT_ALLOWED":
      return "版次請填數字，不要加 V。";
    case "REVISION_MUST_BE_NUMERIC":
      return "版次請使用數字格式，例如 1、2、0.1 或 1.1。";
    case "REVISION_RELEASE_REQUIRES_MAJOR":
      return "發行區版次需使用大版次，例如 1、2、3。";
    case "REVISION_WORKSPACE_REQUIRES_MINOR":
      return "工作區版次需使用小版次，例如 0.1、0.2 或 1.1。";
    default:
      return "版次格式需為大版次 1、2、3，或小版次 0.1、1.1；不可包含 V。";
  }
}
