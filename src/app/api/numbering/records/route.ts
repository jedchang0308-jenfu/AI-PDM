import { NextResponse } from "next/server";
import { createNumberingRecordAsync } from "@/lib/numbering-async";
import { requireNumberingPlatformCommandAsync } from "@/lib/platform-command-context";
import { requirePrincipalNumberingPermissionAsync } from "@/lib/numbering-permission-guard";
import { requestedNumberingCompanyCodeFromRequest } from "@/lib/numbering-company-context";
import type { DrawingPurposeCode, NumberingItemKind } from "@/lib/repositories/numbering-repository";
import { parseCanonicalNumberingItemKind } from "@/lib/numbering-item-kind";
import { parseNumberingStructureType } from "@/lib/numbering-structure-type";

export const runtime = "nodejs";

const purposeCodes = new Set(["M", "R"]);

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const drawingRequested = Boolean(body.drawingRequested ?? body.drawing_requested);
  const drawingOnly = body.drawingOnly === true;
  const access = await requireNumberingPlatformCommandAsync(request, { action: "numbering.create", body });
  if (access.response) return access.response;
  if (drawingRequested && !drawingOnly) {
    const linkAuth = await requirePrincipalNumberingPermissionAsync(request, "action", "numbering.link_variant",
      requestedNumberingCompanyCodeFromRequest(request, body));
    if (linkAuth.response) return linkAuth.response;
    if (linkAuth.company?.companyId !== access.company.companyId) {
      return NextResponse.json({ code: "entitlement_scope_mismatch" }, { status: 403 });
    }
  }

  const coreName = String(body.coreName ?? body.core_name ?? "").trim();
  const itemKind = parseCanonicalNumberingItemKind(body.itemKind ?? body.item_kind) as NumberingItemKind | undefined;
  const rawStructureType = body.structureType ?? body.structure_type;
  const structureType = parseNumberingStructureType(rawStructureType);
  const effectiveStructureType = structureType ?? "unclassified";
  const drawingPurposeCode = normalizeEnum(body.drawingPurposeCode ?? body.drawing_purpose_code, purposeCodes) as DrawingPurposeCode | undefined;
  const customSpecification = String(body.customSpecification ?? body.custom_specification ?? "").trim();
  const seriesCode = String(body.seriesCode ?? body.series_code ?? "").trim();
  const isUniversal = Boolean(body.isUniversal ?? body.is_universal);

  const errors: string[] = [];
  if (drawingOnly && (!drawingRequested || drawingPurposeCode !== "M" || itemKind !== "manufactured")) errors.push("drawingOnly requires a manufacturing drawing");
  if (!coreName) errors.push("coreName is required");
  if (!itemKind) errors.push("itemKind is required");
  if (rawStructureType !== undefined && !structureType) errors.push("structureType must be single_part or assembly");
  if (seriesCode.length > 80) errors.push("seriesCode must be 80 characters or fewer");
  if (drawingRequested && !drawingPurposeCode) errors.push("drawingPurposeCode is required when drawingRequested is true");
  if (itemKind === "manufactured" && !drawingRequested) errors.push("manufactured new roots require a manufacturing drawing");
  if (itemKind === "manufactured" && drawingRequested && drawingPurposeCode !== "M") errors.push("manufactured new roots require drawingPurposeCode M");
  if (itemKind === "purchased" && drawingRequested && drawingPurposeCode !== "R") errors.push("purchased new roots may only add drawingPurposeCode R");
  if (drawingRequested && drawingPurposeCode === "R" && !String(body.drawingPurposeDescription ?? body.drawing_purpose_description ?? "").trim()) {
    errors.push("drawingPurposeDescription is required for reference drawings");
  }

  if (errors.length > 0 || !itemKind) {
    return NextResponse.json({ error: "Invalid numbering record request", details: errors }, { status: 422 });
  }

  try {
    const result = await createNumberingRecordAsync({
      companyId: access.company.companyId,
      coreName,
      ...(drawingOnly ? { drawingOnly } : {}),
      itemKind,
      structureType: effectiveStructureType,
      isUniversal,
      customSpecification,
      seriesCode,
      drawingPurposeCode: drawingRequested ? drawingPurposeCode : undefined,
      drawingPurposeDescription: String(body.drawingPurposeDescription ?? body.drawing_purpose_description ?? "").trim(),
      createdBy: access.actor.pdmUserId,
      idempotencyKey: access.metadata.idempotencyKey
    }, access.metadata);
    return NextResponse.json({ ...result, pdmCompany: access.company }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create numbering record";
    const status = message === "PLATFORM_PRINCIPAL_COMMAND_PERMISSION_DENIED" ? 403
      : message.startsWith("PLATFORM_PRINCIPAL_") ? 503
        : message.includes("REQUIRED") ? 400 : message.includes("UNIQUE") ? 409 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

function normalizeEnum(value: unknown, allowed: Set<string>) {
  const text = String(value ?? "").trim();
  return allowed.has(text) ? text : undefined;
}
