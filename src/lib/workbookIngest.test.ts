import { describe, expect, it, vi, afterEach } from "vitest";
import {
  canContinue,
  contentTypeFor,
  ingestBusy,
  ingestReducer,
  initialIngestState,
  readWorkbook,
  readWorkbookErrorFor,
  regionsNeedingConfirmation,
  type IngestState,
  type ReadWorkbookResponse,
  type WorkbookRegion,
} from "@/lib/workbookIngest";

const region = (id: string, needs: boolean): WorkbookRegion => ({
  region_id: id,
  kind: "grid",
  source: "auto",
  range: { a1: "A1:C3" },
  confidence: 0.8,
  confidence_basis: "x",
  needs_confirmation: needs,
  concerns: needs ? [{ code: "ambiguous_date", message: "Fecha ambigua", severity: "review" }] : [],
});

const result = (regions: WorkbookRegion[]): ReadWorkbookResponse => ({
  workbook_id: "w",
  content_hash: "h",
  cached: false,
  file_name: "f.xlsx",
  file_format: "xlsx",
  warnings: [],
  totals: { regions: regions.length, regions_needing_confirmation: regions.filter((r) => r.needs_confirmation).length, cells: 10, cells_in_regions: 10 },
  sheets: [{ name: "P&L", state: "visible", warnings: [], regions }],
});

describe("ingestReducer", () => {
  it("recorre idle -> uploading -> reading -> review_required", () => {
    let s = ingestReducer(initialIngestState, { type: "start_upload", runId: 1, fileName: "f.xlsx" });
    expect(s.status).toBe("uploading");
    s = ingestReducer(s, { type: "start_read", runId: 1, uploadId: "u1" });
    expect(s.status).toBe("reading");
    s = ingestReducer(s, { type: "success", runId: 1, result: result([]) });
    expect(s.status).toBe("review_required");
  });

  it("descarta una respuesta tardía de una corrida anterior", () => {
    let s = ingestReducer(initialIngestState, { type: "start_upload", runId: 1, fileName: "a.xlsx" });
    s = ingestReducer(s, { type: "start_upload", runId: 2, fileName: "b.xlsx" });
    const late = ingestReducer(s, { type: "success", runId: 1, result: result([]) });
    expect(late).toBe(s);
    expect(late.status).toBe("uploading");
    expect(late.fileName).toBe("b.xlsx");
  });

  it("un error de una corrida vieja no pisa la vigente", () => {
    let s = ingestReducer(initialIngestState, { type: "start_upload", runId: 3, fileName: "a" });
    s = ingestReducer(s, { type: "failure", runId: 2, error: readWorkbookErrorFor(500) });
    expect(s.status).toBe("uploading");
  });

  it("reset invalida las respuestas en vuelo", () => {
    let s = ingestReducer(initialIngestState, { type: "start_upload", runId: 1, fileName: "a" });
    s = ingestReducer(s, { type: "reset" });
    expect(s.status).toBe("idle");
    expect(ingestReducer(s, { type: "success", runId: 1, result: result([]) }).status).toBe("idle");
  });

  it("cambiar de archivo limpia el resultado anterior", () => {
    let s: IngestState = ingestReducer(initialIngestState, { type: "start_upload", runId: 1, fileName: "a" });
    s = ingestReducer(s, { type: "success", runId: 1, result: result([region("r1", false)]) });
    s = ingestReducer(s, { type: "start_upload", runId: 2, fileName: "b" });
    expect(s.result).toBeNull();
  });
});

describe("canContinue / ingestBusy", () => {
  const base = (rs: WorkbookRegion[]): IngestState => ({ ...initialIngestState, status: "review_required", runId: 1, result: result(rs) });

  it("no se puede continuar mientras sube o lee", () => {
    expect(ingestBusy({ ...initialIngestState, status: "uploading" })).toBe(true);
    expect(ingestBusy({ ...initialIngestState, status: "reading" })).toBe(true);
    expect(canContinue({ ...initialIngestState, status: "reading" }, new Set())).toBe(false);
  });

  it("exige confirmar toda región con needs_confirmation", () => {
    const s = base([region("a", true), region("b", false)]);
    expect(canContinue(s, new Set())).toBe(false);
    expect(canContinue(s, new Set(["a"]))).toBe(true);
  });

  it("sin regiones pendientes se puede continuar", () => {
    expect(canContinue(base([region("a", false)]), new Set())).toBe(true);
  });

  it("en error no se puede continuar", () => {
    expect(canContinue({ ...initialIngestState, status: "error" }, new Set())).toBe(false);
  });
});

describe("helpers", () => {
  it("lista las regiones a confirmar con su hoja", () => {
    const list = regionsNeedingConfirmation(result([region("a", true), region("b", false)]));
    expect(list).toHaveLength(1);
    expect(list[0].sheet).toBe("P&L");
  });

  it("mapea cada código de error a un mensaje con paso concreto", () => {
    expect(readWorkbookErrorFor(413).code).toBe("too_large");
    expect(readWorkbookErrorFor(422).code).toBe("unreadable_file");
    expect(readWorkbookErrorFor(409).retryable).toBe(true);
    expect(readWorkbookErrorFor(403).retryable).toBe(false);
    expect(readWorkbookErrorFor(400, "rangos superpuestos").message).toBe("rangos superpuestos");
  });

  it("detecta el content type por nombre o mime", () => {
    expect(contentTypeFor("a.CSV", "")).toBe("text/csv");
    expect(contentTypeFor("a.xlsx", "")).toContain("spreadsheetml");
    expect(contentTypeFor("a.pdf", "application/pdf")).toBeNull();
  });
});

describe("readWorkbook: mensajes del servidor", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("muestra el mensaje del servidor y nunca su código interno", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: "invalid_range", message: "El rango A1:Z9 se pisa con otro." }) }));
    await expect(readWorkbook({ company_id: "c", upload_id: "u" })).rejects.toMatchObject({ message: "El rango A1:Z9 se pisa con otro." });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: "invalid_range" }) }));
    await expect(readWorkbook({ company_id: "c", upload_id: "u" })).rejects.toMatchObject({ code: "invalid_request" });
    await expect(readWorkbook({ company_id: "c", upload_id: "u" })).rejects.not.toMatchObject({ message: "invalid_range" });
  });

  it("un archivo ilegible dice qué hacer y no menciona formatos que no leemos", () => {
    const msg = readWorkbookErrorFor(422).message;
    expect(msg).toContain("contraseña");
    expect(msg).not.toContain(".xls,");
  });
});
