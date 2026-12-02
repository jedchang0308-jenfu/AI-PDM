"use client";

import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { CanonicalRelationMatrixProjection } from "@/lib/pdm-canonical-workbench-contract";
import type { RelationMatrixCell } from "./relation-matrix-table";

type Selection = { scope: string; id: string | null; text: string; issue: string; manual: boolean; incomplete?: boolean };
export function useDrawingPartSelection(scope: string, matrix: CanonicalRelationMatrixProjection,
  drawingNumber: string, cells: RelationMatrixCell[], setCells: Dispatch<SetStateAction<RelationMatrixCell[]>>,
  editable: boolean, saved: {partId: string | null} | null) {
  const drawing = matrix.drawings.find(item => item.number === drawingNumber);
  const linked = cells.filter(cell => cell.drawingNumberId === drawing?.id && cell.relationType);
  const [state, setState] = useState<Selection | null>(null);
  const [editedScope, setEditedScope] = useState<string | null>(null);
  const current = state?.scope === scope ? state : null;
  const implicit = saved ? linked.find(cell => cell.partNumberId === saved.partId) : linked.length === 1 ? linked[0] : null;
  const id = current ? current.id ?? matrix.parts.find(part => part.number === current.text && !current.issue)?.id ?? null : implicit?.partNumberId ?? null;
  const value = current ? current.text : implicit?.partNumber ?? "";
  const seen = useRef("");
  const composing = useRef(false);

  function select(partId: string) {
    const part = matrix.parts.find(item => item.id === partId);
    if (!editable || !part) return;
    if (!linked.some(cell => cell.partNumberId === partId)) {
      apply(part.number, id, true);
      return;
    }
    setState({ scope, id: part.id, text: part.number, issue: "", manual: true });
  }

  const apply = useCallback((text: string, previousId: string | null, manual: boolean, incomplete = false) => {
    if (!editable || !drawing || matrix.issue) return;
    const number = text.trim().toUpperCase();
    const matches = matrix.parts.filter(part => part.number.toUpperCase() === number);
    const target = matches.length === 1 ? matches[0] : null;
    const relation = cells.find(cell => cell.drawingNumberId === drawing.id && cell.partNumberId === previousId);
    const existing = target && cells.find(cell => cell.drawingNumberId === drawing.id && cell.partNumberId === target.id);
    const type = existing?.relationType ?? relation?.relationType ?? "manufacturing_basis";
    let issue = "";
    if (!incomplete && number && !target) issue = matches.length ? "符合多個料號，請選取矩陣列。" : "本根號找不到此料號。";
    if (!incomplete && target && type === "manufacturing_basis" && cells.some(cell =>
      cell.partNumberId === target.id && cell.drawingNumberId !== drawing.id && cell.relationType === "manufacturing_basis")) {
      issue = "此料號已有其他製造依據圖。";
    }
    if (incomplete || issue) {
      setState({ scope, id: previousId, text, issue, manual, incomplete });
      return;
    }
    setCells(before => {
      if ((!previousId || previousId === target?.id) && (!target || existing)) return before;
      const next = before.filter(cell => !(cell.drawingNumberId === drawing.id && cell.partNumberId === previousId));
      if (target && !next.some(cell => cell.drawingNumberId === drawing.id && cell.partNumberId === target.id)) {
        next.push({ drawingNumberId: drawing.id, drawingNumber, partNumberId: target.id, partNumber: target.number, relationType: type });
      }
      return next;
    });
    setState({ scope, id: target?.id ?? null, text: target?.number ?? "", issue: "", manual });
    if (manual) setEditedScope(scope);
  }, [cells, drawing, drawingNumber, editable, matrix, scope, setCells, setState, setEditedScope]);

  const recognize = useCallback((source: string, values: string[]) => {
    if (!editable || saved || current?.manual || !values.length) return;
    const fingerprint = JSON.stringify([scope, source, matrix.matrixEtag, values]);
    if (seen.current === fingerprint) return;
    seen.current = fingerprint;
    if (values.length > 1) {
      setState({ scope, id, text: value, issue: "來源料號不一致，請選用料號。", manual: false });
      return;
    }
    apply(values[0], null, false);
  }, [apply, current?.manual, editable, id, matrix.matrixEtag, saved, scope, value, setState]);

  const pending = current?.manual && (Boolean(current.issue) || current.incomplete || editedScope === scope);
  return { id, value, issue: current?.issue ?? "", options: matrix.parts, editable, pending, select, recognize,
    edit: (text: string) => apply(text, id, true, composing.current),
    compositionStart: () => { composing.current = true; },
    compositionEnd: (text: string) => { composing.current = false; apply(text, id, true); },
    reset: () => { setState(null); setEditedScope(null); },
    committed: () => setEditedScope(null),
    reflectRow: (partId: string | null, number: string) => {
      setState({ scope, id: partId, text: number, issue: "", manual: true });
    }
  };
}
export type DrawingPartSelection = ReturnType<typeof useDrawingPartSelection>;
