import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AnalyzeWorkbookResponse, ConfirmWorkbookResponse, Finding } from "@/lib/workbookAnalysis";
import type { ConnectState } from "@/hooks/useWorkbookConnect";

const flow = {
  state: {} as ConnectState,
  chooseFile: vi.fn(),
  chooseGoogle: vi.fn(),
  analyze: vi.fn(),
  preview: vi.fn(),
  save: vi.fn(),
  resolvePartial: vi.fn(),
  reset: vi.fn(),
  cancelBusy: vi.fn(),
  setSelected: vi.fn(),
  setLocale: vi.fn(),
  reread: vi.fn(),
  answer: vi.fn(),
  goto: vi.fn(),
};
vi.mock("@/hooks/useWorkbookConnect", () => ({ useWorkbookConnect: () => flow }));

import { WorkbookConnectFlow } from "@/components/ingest/WorkbookConnectFlow";
// El uso de IA y espacio se prueba aparte (AiCreditsIndicator, StorageNotice); acá no hay QueryClient.
vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ data: undefined, role: "user", isOwner: true, refetch: () => {} }) }));


const baseState = (over: Partial<ConnectState> = {}): ConnectState => ({
  stage: "sheets",
  busy: null,
  runId: 1,
  source: { kind: "file", uploadId: "u", fileName: "libro.xlsx" },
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
  ...over,
});

const sheet = (name: string) => ({ name, state: "visible", rows: 3, cols: 2 });

const renderFlow = (props: Partial<Parameters<typeof WorkbookConnectFlow>[0]> = {}) =>
  render(<WorkbookConnectFlow companyId="c1" metrics={[]} onDone={vi.fn()} onCancel={vi.fn()} {...props} />);

beforeEach(() => vi.clearAllMocks());

describe("WorkbookConnectFlow: hojas", () => {
  it("con 30 hojas o más suma un buscador y elegir actúa solo sobre lo que se ve", () => {
    const sheets = [...Array.from({ length: 30 }, (_, i) => sheet(`Hoja ${i}`)), sheet("Ventas 2025")];
    flow.state = baseState({ sheets, selected: ["Hoja 1"] });
    renderFlow();
    fireEvent.change(screen.getByLabelText("Buscar hoja"), { target: { value: "ventas" } });
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Elegir las que se ven" }));
    expect(flow.setSelected).toHaveBeenCalledWith(["Hoja 1", "Ventas 2025"]);
  });

  it("con pocas hojas no hay buscador", () => {
    flow.state = baseState({ sheets: [sheet("A"), sheet("B")], selected: ["A"] });
    renderFlow();
    expect(screen.queryByLabelText("Buscar hoja")).toBeNull();
    expect(screen.getByRole("button", { name: "Analizar 1 hoja" })).toBeTruthy();
  });

  it("una búsqueda sin resultados explica qué hacer", () => {
    flow.state = baseState({ sheets: Array.from({ length: 31 }, (_, i) => sheet(`Hoja ${i}`)), selected: [] });
    renderFlow();
    fireEvent.change(screen.getByLabelText("Buscar hoja"), { target: { value: "zzz" } });
    expect(screen.getByText(/Ninguna hoja se llama así/)).toBeTruthy();
  });

  it("un nombre de hoja larguísimo no rompe el ancho", () => {
    const long = "H".repeat(120);
    flow.state = baseState({ sheets: [sheet(long)], selected: [long] });
    renderFlow();
    expect(screen.getByText(long).className).toContain("break-words");
  });
});

describe("WorkbookConnectFlow: errores y esperas", () => {
  it("sin permiso no ofrece reintentar y deja una salida concreta", () => {
    const onCancel = vi.fn();
    flow.state = baseState({
      stage: "pick",
      error: { message: "Solo el dueño de la startup puede conectar planillas.", code: "forbidden", retryable: false, needsReanalysis: false, forbidden: true, step: "upload" },
    });
    renderFlow({ onCancel });
    expect(screen.queryByRole("button", { name: "Probar de nuevo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Empezar de nuevo" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Volver a fuentes de datos" }));
    expect(onCancel).toHaveBeenCalled();
  });

  it("cancelar un análisis no tira el archivo subido", () => {
    flow.state = baseState({ busy: "analyzing", sheets: [sheet("Datos")], selected: ["Datos"] });
    renderFlow();
    expect(screen.getByText(/Analizando la hoja Datos, es la única del archivo/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(flow.cancelBusy).toHaveBeenCalled();
    expect(flow.reset).not.toHaveBeenCalled();
  });

  it("cancelar una subida vuelve al inicio", () => {
    flow.state = baseState({ stage: "pick", busy: "uploading" });
    renderFlow();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(flow.reset).toHaveBeenCalled();
  });
});

describe("WorkbookConnectFlow: listo", () => {
  it("todos los pasos quedan completos y el resumen dice cuánto se guardó", () => {
    flow.state = baseState({
      stage: "done",
      applied: {
        status: "applied",
        summary: { records: { created: 3, updated: 0, unchanged: 0, total: 3 } },
        metrics_connected: [{ metric_id: "m", periods_loaded: 3, first_period: "2026-01", last_period: "2026-03", scenarios: [] }],
      },
    });
    renderFlow();
    expect(screen.getByText("Guardamos 1 métrica con 3 valores.")).toBeTruthy();
    expect(screen.getAllByText(/Completado/)).toHaveLength(3);
  });
});

describe("WorkbookConnectFlow: error al subir", () => {
  const unreadable = {
    message: "No pudimos leer el archivo.",
    code: "unreadable_file",
    retryable: false,
    needsReanalysis: false,
    step: "read" as const,
  };

  it("en la pantalla de subida no repite 'Empezar de nuevo': la salida es elegir otro archivo", () => {
    flow.state = baseState({ stage: "pick", error: unreadable });
    renderFlow();
    expect(screen.queryByRole("button", { name: "Empezar de nuevo" })).toBeNull();
    expect(screen.getByText("Elige otro archivo aquí abajo.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Elegir archivo" })).toBeTruthy();
  });

  it("un .csv ilegible no se describe como dañado: dice qué revisar", () => {
    flow.state = baseState({ stage: "pick" });
    const { container, rerender } = renderFlow();
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["a,b\n1"], "desordenado.csv", { type: "text/csv" })] } });
    expect(flow.chooseFile).toHaveBeenCalled();
    flow.state = baseState({ stage: "pick", error: unreadable });
    rerender(<WorkbookConnectFlow companyId="c1" metrics={[]} onDone={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toContain("misma cantidad de columnas");
    expect(screen.getByRole("alert").textContent).not.toContain("dañado");
  });
});

describe("WorkbookConnectFlow: validación antes de subir (M19)", () => {
  const pick = (file: File) => {
    flow.state = baseState({ stage: "pick" });
    flow.chooseFile.mockClear();
    const { container } = renderFlow();
    fireEvent.change(container.querySelector("input[type=file]") as HTMLInputElement, { target: { files: [file] } });
  };

  it("un archivo de más de 25 MB se rechaza con el mensaje del Data Room y no pide la subida", () => {
    const big = new File(["x"], "libro.xlsx");
    Object.defineProperty(big, "size", { value: 26 * 1024 * 1024 });
    pick(big);
    expect(screen.getByRole("alert").textContent).toBe("El archivo pesa más de 25 MB.");
    expect(flow.chooseFile).not.toHaveBeenCalled();
  });

  it("un tipo no permitido se rechaza con el mensaje del Data Room y no pide la subida", () => {
    pick(new File(["x"], "programa.exe"));
    expect(screen.getByRole("alert").textContent).toContain("Ese tipo de archivo no se puede subir");
    expect(flow.chooseFile).not.toHaveBeenCalled();
  });

  it("un archivo válido de 24 MB sigue", () => {
    const ok = new File(["x"], "libro.xlsx");
    Object.defineProperty(ok, "size", { value: 24 * 1024 * 1024 });
    pick(ok);
    expect(flow.chooseFile).toHaveBeenCalled();
  });
});

describe("WorkbookConnectFlow: revisión y resumen en la misma pantalla", () => {
  const scalar = (needs: boolean): Finding => ({
    region_ref: { region_id: "r", sheet: "Datos", range: "B2" },
    confidence: 0.9,
    confidence_basis: "x",
    concerns: [],
    source: "deterministic",
    finding_id: "f1",
    kind: "scalar",
    needs_confirmation: needs,
    label: "Caja",
    value: 100,
    cell: "B2",
    period: { proposed: "2026-03", reason: "dice marzo" },
    suggested_metric_id: null,
  });
  const analysis = (f: Finding): AnalyzeWorkbookResponse => ({
    analysis_id: "a1",
    status: "completed",
    cached: false,
    sheets: [{ name: "Datos", state: "visible", included: true }],
    findings: [f],
    unresolved: [],
    warnings: [],
    totals: { findings: 1, findings_needing_confirmation: f.needs_confirmation ? 1 : 0, unresolved: 0 },
  });
  const dry = (over: Partial<ConfirmWorkbookResponse> = {}): ConfirmWorkbookResponse => ({
    status: "dry_run",
    summary: { records: { created: 3, updated: 0, unchanged: 0, total: 3 } },
    ...over,
  });

  it("cuando no queda nada por confirmar, calcula qué se guarda sin pedir otro paso", async () => {
    flow.state = baseState({ stage: "review", analysis: analysis(scalar(false)), analysisSeq: 1 });
    renderFlow();
    expect(screen.queryByRole("button", { name: /Revisar y guardar/ })).toBeNull();
    await waitFor(() => expect(flow.preview).toHaveBeenCalledTimes(1));
  });

  it("con algo pendiente no calcula nada todavía", async () => {
    flow.state = baseState({ stage: "review", analysis: analysis(scalar(true)), analysisSeq: 1 });
    renderFlow();
    await new Promise((r) => setTimeout(r, 600));
    expect(flow.preview).not.toHaveBeenCalled();
  });

  it("si hubo un error no repite la vista previa en bucle", async () => {
    flow.state = baseState({
      stage: "review",
      analysis: analysis(scalar(false)),
      analysisSeq: 1,
      error: { message: "No pudimos preparar el resumen.", code: "http_500", retryable: true, needsReanalysis: false, step: "check" },
    });
    renderFlow();
    await new Promise((r) => setTimeout(r, 600));
    expect(flow.preview).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Probar de nuevo" }));
    expect(flow.preview).toHaveBeenCalledTimes(1);
  });

  it("muestra el resumen debajo de las tarjetas con un solo Guardar", () => {
    flow.state = baseState({ stage: "review", analysis: analysis(scalar(false)), analysisSeq: 1, dryRun: dry() });
    renderFlow();
    // las tarjetas siguen a la vista y el resumen aparece abajo
    expect(screen.getByText("Caja: 100")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Esto se va a guardar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Volver a revisar" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Guardar planilla" }));
    expect(flow.save).toHaveBeenCalledTimes(1);
  });

  it("mientras se prepara avisa que todavía no se guarda nada", () => {
    flow.state = baseState({ stage: "review", analysis: analysis(scalar(false)), analysisSeq: 1, previewing: true });
    renderFlow();
    expect(screen.getByText(/Todavía no se guarda nada/)).toBeTruthy();
    expect(screen.getByText("Caja: 100")).toBeTruthy();
  });

  it("un mes parcial que pisaría un valor bloquea Guardar y deja elegir sin cambiar de pantalla", () => {
    flow.state = baseState({
      stage: "review",
      analysis: analysis(scalar(false)),
      analysisSeq: 1,
      dryRun: dry({ partial_overwrites: [{ finding_id: "f1", period: "2026-06", metric_id: "m", previous: 350, new: 999 }] }),
    });
    renderFlow();
    expect((screen.getByRole("button", { name: /^Guardar/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Conservar lo que ya tenía" }));
    expect(flow.resolvePartial).toHaveBeenCalledWith("keep", expect.any(Set));
  });
});

describe("WorkbookConnectFlow: errores y vigencia del resumen", () => {
  const scalarF = (needs: boolean): Finding => ({
    region_ref: { region_id: "r", sheet: "Datos", range: "B2" },
    confidence: 0.9,
    confidence_basis: "x",
    concerns: [],
    source: "deterministic",
    finding_id: "f1",
    kind: "scalar",
    needs_confirmation: needs,
    label: "Caja",
    value: 100,
    cell: "B2",
    period: { proposed: "2026-03", reason: "dice marzo" },
    suggested_metric_id: null,
  });
  const analysisOf = (f: Finding): AnalyzeWorkbookResponse => ({
    analysis_id: "a1",
    status: "completed",
    cached: false,
    sheets: [{ name: "Datos", state: "visible", included: true }],
    findings: [f],
    unresolved: [],
    warnings: [],
    totals: { findings: 1, findings_needing_confirmation: f.needs_confirmation ? 1 : 0, unresolved: 0 },
  });

  it("un error al armar el resumen aparece junto al resumen, con reintento y una salida que no descarta nada", () => {
    flow.state = baseState({
      stage: "review",
      analysis: analysisOf(scalarF(false)),
      analysisSeq: 1,
      error: { message: "No pudimos preparar el resumen. Prueba de nuevo.", code: "http_500", retryable: true, needsReanalysis: false, step: "check" },
    });
    renderFlow();
    expect(screen.getByRole("alert").textContent).toContain("No pudimos preparar el resumen");
    expect(screen.queryByRole("button", { name: "Empezar de nuevo" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Volver a revisar" }));
    expect(flow.goto).toHaveBeenCalledWith("review");
    expect(flow.reset).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Probar de nuevo" }));
    expect(flow.preview).toHaveBeenCalledTimes(1);
  });

  it("un error de guardado reintenta guardando, sin pasar por reanalizar", () => {
    flow.state = baseState({
      stage: "review",
      analysis: analysisOf(scalarF(false)),
      analysisSeq: 1,
      dryRun: { status: "dry_run", summary: { records: { created: 1, updated: 0, unchanged: 0, total: 1 } } },
      error: { message: "No pudimos guardar.", code: "http_500", retryable: true, needsReanalysis: false, step: "save" },
    });
    renderFlow();
    fireEvent.click(screen.getByRole("button", { name: "Probar de nuevo" }));
    expect(flow.save).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Guardar planilla" })).toBeNull();
  });

  it("un resumen ya calculado no se muestra si todavía queda algo por decidir", () => {
    flow.state = baseState({
      stage: "review",
      analysis: analysisOf(scalarF(true)),
      analysisSeq: 1,
      dryRun: { status: "dry_run", summary: { records: { created: 1, updated: 0, unchanged: 0, total: 1 } } },
    });
    renderFlow();
    expect(screen.queryByRole("heading", { name: "Esto se va a guardar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Guardar planilla" })).toBeNull();
  });

  it("el texto de la búsqueda sin resultados no usa 'Borrá'", () => {
    flow.state = baseState({ sheets: Array.from({ length: 31 }, (_, i) => sheet(`Hoja ${i}`)), selected: [] });
    renderFlow();
    fireEvent.change(screen.getByLabelText("Buscar hoja"), { target: { value: "zzz" } });
    expect(document.body.textContent).not.toMatch(/Borrá/);
    expect(screen.getByText(/Limpia la búsqueda/)).toBeTruthy();
  });
});
