import { describe, it, expect } from "vitest";
import { connectReducer, type ConnectState } from "@/hooks/useWorkbookConnect";
import type { AnalyzeWorkbookResponse, ConfirmWorkbookResponse } from "@/lib/workbookAnalysis";

const base = (): ConnectState => ({
  stage: "pick",
  busy: null,
  runId: 1,
  source: null,
  locale: "es-AR",
  manualRegions: [],
  sheets: [],
  selected: [],
  analysis: null,
  analysisSeq: 0,
  answers: {},
  dryRun: null,
  previewing: false,
  applied: null,
  error: null,
});

const analysis = { analysis_id: "a", findings: [] } as unknown as AnalyzeWorkbookResponse;
const dry = { status: "preview", summary: { records: { created: 1, updated: 0, unchanged: 0, total: 1 } } } as unknown as ConfirmWorkbookResponse;

describe("connectReducer", () => {
  it("descarta respuestas de una corrida anterior", () => {
    const s = base();
    const late = connectReducer(s, { type: "analysis", runId: 0, analysis });
    expect(late).toBe(s);
    expect(connectReducer(s, { type: "fail", runId: 0, error: { message: "x", code: "x", retryable: true, needsReanalysis: false, step: "analyze" } })).toBe(s);
  });

  it("reset invalida todo lo que estaba en vuelo", () => {
    let s: ConnectState = { ...base(), stage: "review", analysis };
    s = connectReducer(s, { type: "reset" });
    expect(s.stage).toBe("pick");
    expect(s.runId).toBe(2);
    expect(connectReducer(s, { type: "analysis", runId: 1, analysis })).toBe(s);
  });

  it("al analizar, las respuestas y el resumen anteriores se descartan", () => {
    const s = connectReducer({ ...base(), answers: { f1: { finding_id: "f1", action: "skip" } }, dryRun: dry }, { type: "analysis", runId: 1, analysis });
    expect(s.stage).toBe("review");
    expect(s.answers).toEqual({});
    expect(s.dryRun).toBeNull();
  });

  it("cambiar una respuesta invalida el resumen ya calculado", () => {
    let s = connectReducer({ ...base(), stage: "review", dryRun: dry }, { type: "answer", findingId: "f1", decision: { finding_id: "f1", action: "accept" } });
    expect(s.dryRun).toBeNull();
    expect(Object.keys(s.answers)).toEqual(["f1"]);
    s = connectReducer(s, { type: "answer", findingId: "f1", decision: null });
    expect(s.answers).toEqual({});
  });

  it("un error no cambia de pantalla y libera el estado de carga", () => {
    const s = connectReducer({ ...base(), stage: "review", busy: "saving" }, { type: "fail", runId: 1, error: { message: "m", code: "c", retryable: true, needsReanalysis: false, step: "save" } });
    expect(s.stage).toBe("review");
    expect(s.busy).toBeNull();
    expect(s.error?.step).toBe("save");
  });

  it("volver de pantalla limpia el error", () => {
    const s = connectReducer({ ...base(), stage: "review", error: { message: "m", code: "c", retryable: true, needsReanalysis: false, step: "check" } }, { type: "goto", stage: "review" });
    expect(s.error).toBeNull();
  });

  it("guarda las hojas elegidas y las zonas releídas", () => {
    let s = connectReducer(base(), { type: "sheets", runId: 1, sheets: [{ name: "A", state: "visible" }, { name: "B", state: "hidden" }], selected: ["A"] });
    expect(s.stage).toBe("sheets");
    s = connectReducer(s, { type: "select", selected: ["A", "B"] });
    expect(s.selected).toEqual(["A", "B"]);
    s = connectReducer(s, { type: "regions", regions: [{ sheet: "A", range: "A1:D10", kind: "table" }] });
    expect(s.manualRegions).toHaveLength(1);
  });

  it("cada análisis nuevo cambia la versión para que la revisión se rearme", () => {
    const a = connectReducer(base(), { type: "analysis", runId: 1, analysis });
    const b = connectReducer(a, { type: "analysis", runId: 1, analysis });
    expect(b.analysisSeq).toBe(a.analysisSeq + 1);
  });

  it("cancelar una espera libera la pantalla y descarta la respuesta que llegue tarde", () => {
    const s = connectReducer({ ...base(), stage: "sheets", busy: "analyzing" }, { type: "cancel_busy", runId: 1 });
    expect(s.busy).toBeNull();
    expect(s.stage).toBe("sheets");
    expect(connectReducer(s, { type: "analysis", runId: 1, analysis })).toBe(s);
  });

  it("la vista previa no cambia de pantalla ni bloquea la revisión", () => {
    let s = connectReducer({ ...base(), stage: "review", analysis }, { type: "preview_start", runId: 1 });
    expect(s.previewing).toBe(true);
    expect(s.busy).toBeNull();
    s = connectReducer(s, { type: "preview", runId: 1, dryRun: dry });
    expect(s.stage).toBe("review");
    expect(s.previewing).toBe(false);
    expect(s.dryRun).toBe(dry);
  });

  it("cambiar una respuesta descarta la vista previa en curso", () => {
    const s = connectReducer({ ...base(), stage: "review", previewing: true, dryRun: dry }, { type: "answer", findingId: "f1", decision: { finding_id: "f1", action: "skip" } });
    expect(s.previewing).toBe(false);
    expect(s.dryRun).toBeNull();
  });

  it("un error en la vista previa deja la revisión a la vista y apaga el cálculo", () => {
    const s = connectReducer(
      { ...base(), stage: "review", previewing: true },
      { type: "fail", runId: 1, error: { message: "m", code: "c", retryable: true, needsReanalysis: false, step: "check" } }
    );
    expect(s.stage).toBe("review");
    expect(s.previewing).toBe(false);
    expect(s.error?.step).toBe("check");
  });

  it("cambiar una respuesta limpia un error viejo de resumen o de guardado, pero no uno de lectura", () => {
    const err = (step: "check" | "save" | "read") => ({ message: "m", code: "http_500", retryable: true, needsReanalysis: false, step });
    const decision = { finding_id: "f1", action: "skip" as const };
    expect(connectReducer({ ...base(), stage: "review", error: err("save") }, { type: "answer", findingId: "f1", decision }).error).toBeNull();
    expect(connectReducer({ ...base(), stage: "review", error: err("check") }, { type: "answer", findingId: "f1", decision }).error).toBeNull();
    expect(connectReducer({ ...base(), stage: "review", error: err("read") }, { type: "answer", findingId: "f1", decision }).error).not.toBeNull();
  });
});
