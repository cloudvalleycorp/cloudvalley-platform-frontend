import { track } from "@/lib/analytics";
import { useCallback, useEffect, useReducer, useRef } from "react";
import {
  deleteWorkbookUpload,
  readWorkbook,
  ReadWorkbookError,
  uploadWorkbookFile,
  type ManualRegion,
  type ReadWorkbookResponse,
  type WorkbookLocale,
} from "@/lib/workbookIngest";
import { regionsForSheets, resolvePartialDecisions } from "@/lib/workbookDecisions";
import { creditAudience } from "@/lib/aiCredits";
import { useOptionalAuth } from "@/contexts/AuthContext";
import {
  ANALYZE_TIMEOUT_MS,
  analyzeWorkbook,
  buildDecisions,
  confirmWorkbook,
  defaultSelectedSheets,
  missingDecisionIds,
  WorkbookApiError,
  type AnalyzeWorkbookResponse,
  type ConfirmWorkbookResponse,
  type FindingDecision,
  type PartialOverwrite,
} from "@/lib/workbookAnalysis";

// Flujo reutilizable de conexión de planilla. No sabe nada de fondos ni KPIs:
// recibe una empresa y una fuente, y devuelve lo que se cargó.
export type ConnectSource =
  | { kind: "file"; uploadId: string; fileName: string }
  | { kind: "google"; accountId: string; spreadsheetId: string; fileName: string };

export type ConnectStage = "pick" | "sheets" | "review" | "done";
export type ConnectBusy = "uploading" | "reading" | "analyzing" | "saving" | null;

export type SheetOption = { name: string; state: string; rows?: number; cols?: number };

export type ConnectError = {
  message: string;
  code: string;
  // Qué puede hacer el usuario ahora: reintentar el último paso o volver a analizar.
  retryable: boolean;
  needsReanalysis: boolean;
  // Sin permiso: reintentar no sirve, la salida es volver.
  forbidden?: boolean;
  detail?: Record<string, unknown>;
  // Qué paso falló: el botón "Probar de nuevo" repite exactamente ese paso.
  step: FailedStep;
};

export type FailedStep = "upload" | "read" | "analyze" | "check" | "save";

export type ConnectState = {
  stage: ConnectStage;
  busy: ConnectBusy;
  runId: number;
  source: ConnectSource | null;
  locale: WorkbookLocale;
  // Zonas que el usuario pidió leer de otra forma (ej. como listado). Se
  // reenvían en cada análisis para que no se pierdan al reintentar.
  manualRegions: ManualRegion[];
  sheets: SheetOption[];
  selected: string[];
  analysis: AnalyzeWorkbookResponse | null;
  // Cambia con cada análisis nuevo: la revisión descarta lo que tenía en pantalla.
  analysisSeq: number;
  answers: Record<string, FindingDecision>;
  // Vista previa de lo que se guarda (dry_run). Se calcula sola cuando todo está confirmado y no bloquea la revisión.
  dryRun: ConfirmWorkbookResponse | null;
  previewing: boolean;
  applied: ConfirmWorkbookResponse | null;
  error: ConnectError | null;
};

const initial: ConnectState = {
  stage: "pick",
  busy: null,
  runId: 0,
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
};

type Action =
  | { type: "reset" }
  | { type: "busy"; runId: number; busy: ConnectBusy; source?: ConnectSource }
  | { type: "sheets"; runId: number; sheets: SheetOption[]; selected: string[] }
  | { type: "analysis"; runId: number; analysis: AnalyzeWorkbookResponse }
  | { type: "preview_start"; runId: number }
  | { type: "preview"; runId: number; dryRun: ConfirmWorkbookResponse }
  | { type: "applied"; runId: number; applied: ConfirmWorkbookResponse }
  | { type: "fail"; runId: number; error: ConnectError }
  | { type: "cancel_busy"; runId: number }
  | { type: "select"; selected: string[] }
  | { type: "locale"; locale: WorkbookLocale }
  | { type: "regions"; regions: ManualRegion[] }
  | { type: "answer"; findingId: string; decision: FindingDecision | null }
  | { type: "goto"; stage: ConnectStage };

export function connectReducer(state: ConnectState, action: Action): ConnectState {
  if ("runId" in action && action.runId !== state.runId) return state;
  switch (action.type) {
    case "reset":
      return { ...initial, runId: state.runId + 1 };
    case "busy":
      return { ...state, busy: action.busy, error: null, source: action.source ?? state.source };
    case "sheets":
      return { ...state, busy: null, stage: "sheets", sheets: action.sheets, selected: action.selected };
    case "analysis":
      return { ...state, busy: null, stage: "review", analysis: action.analysis, analysisSeq: state.analysisSeq + 1, answers: {}, dryRun: null, previewing: false };
    case "preview_start":
      return { ...state, previewing: true, error: null };
    case "preview":
      return { ...state, previewing: false, dryRun: action.dryRun };
    case "applied":
      return { ...state, busy: null, stage: "done", applied: action.applied };
    case "fail":
      return { ...state, busy: null, previewing: false, error: action.error };
    case "cancel_busy":
      // Se invalida la corrida: si la respuesta llega tarde, se descarta.
      return { ...state, busy: null, runId: state.runId + 1 };
    case "select":
      return { ...state, selected: action.selected };
    case "locale":
      return { ...state, locale: action.locale };
    case "regions":
      return { ...state, manualRegions: action.regions };
    case "answer": {
      const answers = { ...state.answers };
      if (action.decision) answers[action.findingId] = action.decision;
      else delete answers[action.findingId];
      // Un error de resumen o de guardado era sobre decisiones que ya cambiaron: no se arrastra.
      const stale = state.error?.step === "check" || state.error?.step === "save";
      return { ...state, answers, dryRun: null, previewing: false, error: stale ? null : state.error };
    }
    case "goto":
      return { ...state, stage: action.stage, error: null };
  }
}

function toError(err: unknown, step: FailedStep): ConnectError {
  if (err instanceof WorkbookApiError) {
    return { message: err.message, code: err.code, retryable: err.retryable, needsReanalysis: err.needsReanalysis, forbidden: err.status === 403 && err.code !== "ai_feature_locked", detail: err.detail, step };
  }
  if (err instanceof ReadWorkbookError) {
    return { message: err.message, code: err.code, retryable: err.retryable, needsReanalysis: false, forbidden: err.code === "forbidden", step };
  }
  if (err instanceof DOMException && err.name === "AbortError") {
    return {
      message: "El análisis tardó más de lo esperado y lo cortamos. Tu archivo sigue subido: prueba de nuevo.",
      code: "timeout",
      retryable: true,
      needsReanalysis: false,
      step,
    };
  }
  return { message: "No pudimos completar la operación. Prueba de nuevo en un minuto.", code: "unknown", retryable: true, needsReanalysis: false, step };
}

export function useWorkbookConnect(companyId: string | null) {
  const [state, dispatch] = useReducer(connectReducer, initial);
  const stateRef = useRef(state);
  stateRef.current = state;
  const abortRef = useRef<AbortController | null>(null);
  // Archivo subido que todavía no se usó: se borra si el usuario se va sin guardar.
  const uploadRef = useRef<string | null>(null);
  // Pedidos que el usuario canceló a propósito: no se muestran como error.
  const cancelledRef = useRef(new WeakSet<AbortController>());
  // Una respuesta de vista previa que llega tarde (el usuario ya cambió algo, o se volvió a analizar) se descarta.
  const previewSeq = useRef(0);
  // S-D5: el aviso de consultas de IA usa la salida del rol (igual que usePlatformAgent). Ref para no rehacer los callbacks.
  const auth = useOptionalAuth();
  const audienceRef = useRef(creditAudience(auth?.role, auth?.is_owner));
  audienceRef.current = creditAudience(auth?.role, auth?.is_owner);

  const discardUpload = () => {
    if (companyId && uploadRef.current) void deleteWorkbookUpload(companyId, uploadRef.current);
    uploadRef.current = null;
  };

  const cancelInFlight = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  // Al desmontar se corta lo que esté en vuelo.
  // Si se va sin guardar, el archivo subido que no se usó también se borra.
  useEffect(
    () => () => {
      cancelInFlight();
      if (stateRef.current.stage !== "done") discardUpload();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const newRun = (): number => {
    cancelInFlight();
    discardUpload();
    dispatch({ type: "reset" });
    return stateRef.current.runId + 1;
  };

  const sourceBody = (s: ConnectSource) =>
    s.kind === "file" ? { upload_id: s.uploadId } : { account_id: s.accountId, spreadsheet_id: s.spreadsheetId, source: "sheet" as const };

  const analyze = useCallback(
    async (opts?: {
      force?: boolean;
      selected?: string[];
      locale?: WorkbookLocale;
      manualRegions?: ManualRegion[];
      // Para encadenar justo después de leer las hojas, antes de que el estado se actualice.
      source?: ConnectSource;
      sheets?: SheetOption[];
      skipBusyCheck?: boolean;
    }) => {
      const s = stateRef.current;
      const source = opts?.source ?? s.source;
      if (!companyId || !source || (s.busy && !opts?.skipBusyCheck)) return;
      const runId = s.runId;
      const selected = opts?.selected ?? s.selected;
      const allNames = (opts?.sheets ?? s.sheets).map((x) => x.name);
      // Con más de una hoja siempre se manda la lista explícita: la selección del
      // usuario (incluidas las ocultas) es la que se analiza, no un valor por defecto.
      const include = selected.length > 0 && allNames.length > 1 ? allNames.filter((n) => selected.includes(n)) : undefined;
      const controller = new AbortController();
      abortRef.current = controller;
      const timer = setTimeout(() => controller.abort(), ANALYZE_TIMEOUT_MS);
      // Las zonas marcadas a mano en hojas que ya no se analizan se descartan.
      const regions = regionsForSheets(opts?.manualRegions ?? s.manualRegions, include);
      dispatch({ type: "busy", runId, busy: "analyzing" });
      try {
        const analysis = await analyzeWorkbook(
          {
            company_id: companyId,
            ...sourceBody(source),
            locale: opts?.locale ?? s.locale,
            ...(regions.length > 0 ? { manual_regions: regions } : {}),
            ...(include ? { include_sheets: include } : {}),
            ...(opts?.force ? { force: true } : {}),
          },
          controller.signal,
          audienceRef.current
        );
        previewSeq.current++;
        dispatch({ type: "analysis", runId, analysis });
      } catch (err) {
        if (cancelledRef.current.has(controller) || (controller.signal.aborted && stateRef.current.runId !== runId)) return;
        dispatch({ type: "fail", runId, error: toError(err, "analyze") });
      } finally {
        clearTimeout(timer);
      }
    },
    [companyId]
  );

  // Lee la lista de hojas (sin interpretar) para que el usuario elija qué analizar.
  const readSheets = useCallback(
    async (source: ConnectSource, runId: number) => {
      if (!companyId) return;
      const controller = new AbortController();
      abortRef.current = controller;
      dispatch({ type: "busy", runId, busy: "reading", source });
      try {
        const wb: ReadWorkbookResponse = await readWorkbook({ company_id: companyId, ...sourceBody(source), locale: stateRef.current.locale }, controller.signal);
        const sheets: SheetOption[] = wb.sheets.map((sh) => ({ name: sh.name, state: sh.state, rows: sh.dimensions?.rows, cols: sh.dimensions?.cols }));
        let selected = [...defaultSelectedSheets(sheets)];
        if (selected.length === 0) selected = sheets.map((sh) => sh.name);
        dispatch({ type: "sheets", runId, sheets, selected });
        // Un libro con una sola hoja no necesita elegir: se analiza directo.
        if (sheets.length === 1) {
          void analyze({ selected, source, sheets, skipBusyCheck: true });
        }
      } catch (err) {
        if (controller.signal.aborted && stateRef.current.runId !== runId) return;
        dispatch({ type: "fail", runId, error: toError(err, "read") });
      }
    },
    [companyId, analyze]
  );

  const chooseFile = useCallback(
    async (file: File) => {
      if (!companyId) return;
      const runId = newRun();
      const controller = new AbortController();
      abortRef.current = controller;
      dispatch({ type: "busy", runId, busy: "uploading" });
      let uploadId: string;
      try {
        uploadId = await uploadWorkbookFile(companyId, file, controller.signal);
      } catch (err) {
        if (controller.signal.aborted && stateRef.current.runId !== runId) return;
        dispatch({ type: "fail", runId, error: toError(err, "upload") });
        return;
      }
      uploadRef.current = uploadId;
      await readSheets({ kind: "file", uploadId, fileName: file.name }, runId);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [companyId, readSheets]
  );

  const chooseGoogle = useCallback(
    async (accountId: string, spreadsheetId: string, fileName: string) => {
      const runId = newRun();
      await readSheets({ kind: "google", accountId, spreadsheetId, fileName }, runId);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [readSheets]
  );

  const decisionsBody = (override?: Record<string, FindingDecision>) => {
    const s = stateRef.current;
    if (!companyId || !s.analysis) return null;
    const answers = new Map(Object.entries(override ?? s.answers));
    if (missingDecisionIds(s.analysis.findings, answers).length > 0) return null;
    return {
      company_id: companyId,
      analysis_id: s.analysis.analysis_id,
      decisions: buildDecisions(s.analysis.findings, answers),
      ...(s.analysis.catalog_hash ? { catalog_hash: s.analysis.catalog_hash } : {}),
      ...(s.source?.kind === "google" ? { account_id: s.source.accountId } : {}),
    };
  };

  // Calcula qué se va a guardar sin guardar nada. No bloquea: la revisión sigue a la vista.
  const preview = useCallback(
    async (override?: Record<string, FindingDecision>): Promise<void> => {
      const s = stateRef.current;
      const body = decisionsBody(override);
      if (!body || s.busy) return;
      const seq = ++previewSeq.current;
      const runId = s.runId;
      dispatch({ type: "preview_start", runId });
      try {
        const res = await confirmWorkbook({ ...body, dry_run: true }, undefined, audienceRef.current);
        if (seq === previewSeq.current) dispatch({ type: "preview", runId, dryRun: res });
      } catch (err) {
        if (seq === previewSeq.current) dispatch({ type: "fail", runId, error: toError(err, "check") });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [companyId]
  );

  const save = useCallback(
    async (): Promise<void> => {
      const s = stateRef.current;
      const body = decisionsBody();
      // Solo se guarda lo que el usuario vio en un resumen vigente: cualquier cambio lo descarta.
      if (!body || s.busy || !s.dryRun || (s.dryRun.partial_overwrites ?? []).length > 0) return;
      previewSeq.current++;
      const runId = s.runId;
      dispatch({ type: "busy", runId, busy: "saving" });
      try {
        const res = await confirmWorkbook({ ...body, dry_run: false }, undefined, audienceRef.current);
        track("data_loaded", { kind: "workbook" });
        dispatch({ type: "applied", runId, applied: res });
      } catch (err) {
        // Un mes parcial que pisaría un valor cargado no se escribe: se muestra cuáles son
        // en la vista previa y se deja elegir. No es un error del usuario.
        if (err instanceof WorkbookApiError && err.code === "partial_period_overwrite") {
          const partials = (err.detail.partial_overwrites ?? []) as PartialOverwrite[];
          if (partials.length === 0) {
            dispatch({
              type: "fail",
              runId,
              error: { message: "No pudimos revisar los meses incompletos. Vuelve a revisar y prueba de nuevo.", code: err.code, retryable: true, needsReanalysis: false, step: "check" },
            });
            return;
          }
          dispatch({ type: "busy", runId, busy: null });
          dispatch({ type: "preview", runId, dryRun: { status: "dry_run", synthetic: true, summary: { records: { created: 0, updated: 0, unchanged: 0, total: 0 } }, partial_overwrites: partials } });
          return;
        }
        dispatch({ type: "fail", runId, error: toError(err, "save") });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [companyId]
  );

  // Elige qué hacer con los meses parciales que pisarían un valor cargado y recalcula la vista previa.
  const resolvePartial = useCallback(
    (mode: "keep" | "replace", assignable: ReadonlySet<string>) => {
      const s = stateRef.current;
      const partials = s.dryRun?.partial_overwrites ?? [];
      if (!s.analysis || partials.length === 0) return;
      const next = { ...s.answers };
      for (const d of resolvePartialDecisions(s.analysis.findings, new Map(Object.entries(s.answers)), partials, mode, assignable)) {
        next[d.finding_id] = d;
        dispatch({ type: "answer", findingId: d.finding_id, decision: d });
      }
      void preview(next);
    },
    [preview]
  );

  // Corta un análisis o una revisión en curso sin perder el archivo ni la pantalla anterior.
  const cancelBusy = useCallback(() => {
    const s = stateRef.current;
    if (abortRef.current) cancelledRef.current.add(abortRef.current);
    cancelInFlight();
    dispatch({ type: "cancel_busy", runId: s.runId });
  }, []);

  const reset = useCallback(() => {
    cancelInFlight();
    previewSeq.current++;
    if (stateRef.current.stage !== "done") discardUpload();
    else uploadRef.current = null;
    dispatch({ type: "reset" });
  }, [companyId]);

  return {
    state,
    chooseFile,
    chooseGoogle,
    analyze,
    preview,
    save,
    resolvePartial,
    reset,
    cancelBusy,
    setSelected: (selected: string[]) => dispatch({ type: "select", selected }),
    setLocale: (locale: WorkbookLocale) => dispatch({ type: "locale", locale }),
    // Relee una zona con otro significado y vuelve a analizar con las regiones acumuladas.
    reread: (regions: ManualRegion[]) => {
      dispatch({ type: "regions", regions });
      void analyze({ force: true, manualRegions: regions });
    },
    answer: (findingId: string, decision: FindingDecision | null) => {
      previewSeq.current++;
      dispatch({ type: "answer", findingId, decision });
    },
    goto: (stage: ConnectStage) => {
      previewSeq.current++;
      dispatch({ type: "goto", stage });
    },
  };
}
