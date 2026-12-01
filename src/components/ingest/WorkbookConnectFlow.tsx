import { validateUploadFile } from "@/lib/uploadValidation";
import { AiCreditsIndicator } from "@/components/plan/AiCreditsIndicator";
import { StorageNotice } from "@/components/plan/StorageNotice";
import { PremiumLockedNotice } from "@/components/PremiumLockedNotice";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileSpreadsheet, UploadCloud } from "lucide-react";
import { Button } from "@/components/ds";
import { cn } from "@/lib/utils";
import type { MetricDef } from "@/lib/metrics";
import type { ConfirmWorkbookResponse } from "@/lib/workbookAnalysis";
import type { WorkbookLocale } from "@/lib/workbookIngest";
import { manualKindFor, mergeManualRegions, periodRangeLabel, readyNeedsDecision, setReadAs, tableRegionFor } from "@/lib/workbookDecisions";
import { useWorkbookConnect, type ConnectStage } from "@/hooks/useWorkbookConnect";
import { ReviewStep, type ReviewContext } from "@/components/ingest/ReviewStep";
import { NewMetricDialog } from "@/components/ingest/NewMetricDialog";
import { createInputMetric, type MetricPreset, type NewMetricInput } from "@/lib/workbookMetrics";
import { SummaryStep } from "@/components/ingest/SummaryStep";
import { UndoImportDialog } from "@/components/ingest/UndoImportDialog";
import type { UndoWorkbookResponse } from "@/lib/workbookAnalysis";

const SELECT_CLASS =
  "min-h-btn-lg rounded-btn border border-border-control bg-bg px-3 text-base focus-visible:outline-none focus-visible:shadow-focus";

type Props = {
  companyId: string;
  metrics: MetricDef[];
  // Si viene una planilla de Google ya elegida, se arranca directo en las hojas.
  google?: { accountId: string; spreadsheetId: string; name: string } | null;
  onDone: (result: ConfirmWorkbookResponse) => void;
  onCancel: () => void;
  // Se llama al crear una métrica desde la revisión, para refrescar el catálogo de afuera.
  onMetricsChanged?: () => void;
};

const STEPS: { label: string; stages: ConnectStage[] }[] = [
  { label: "Subir", stages: ["pick", "sheets"] },
  { label: "Revisar", stages: ["review"] },
  { label: "Listo", stages: ["done"] },
];

function Stepper({ stage }: { stage: ConnectStage }) {
  // En "Listo" todos los pasos quedan completos.
  const current = stage === "done" ? STEPS.length : STEPS.findIndex((s) => s.stages.includes(stage));
  return (
    <ol className="flex flex-wrap items-center gap-x-3 gap-y-2" aria-label="Progreso">
      {STEPS.map((s, i) => (
        <li key={s.label} className="flex items-center gap-2" aria-current={i === current ? "step" : undefined}>
          <span
            className={cn(
              "flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold",
              i < current && "bg-success text-bg",
              i === current && "bg-btn-primary-bg text-btn-primary-text",
              i > current && "border border-border text-text-secondary"
            )}
          >
            {i < current ? "✓" : i + 1}
          </span>
          {i < current && <span className="sr-only">Completado: </span>}
          <span className={cn("text-base", i === current ? "font-medium" : "text-text-secondary")}>{s.label}</span>
          {i < STEPS.length - 1 && <span aria-hidden="true" className="mx-1 w-8 border-t border-border" />}
        </li>
      ))}
    </ol>
  );
}

const BUSY_COPY = {
  uploading: { title: "Subiendo tu archivo", detail: "No cierres esta pestaña." },
  reading: { title: "Leyendo las hojas", detail: "Detectamos tablas, cuadrículas y valores sueltos." },
  analyzing: { title: "Entendiendo qué es cada dato", detail: "Los valores salen de tus celdas. Solo proponemos a qué métrica corresponde cada uno." },
  saving: { title: "Guardando tus datos", detail: "Esto puede tardar unos segundos." },
} as const;

function BusyPanel({ busy, note, onCancel }: { busy: keyof typeof BUSY_COPY; note?: string; onCancel: () => void }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    setSeconds(0);
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);
  const copy = BUSY_COPY[busy];
  // Un guardado en curso no se puede cortar sin saber si ya se escribió: no hay Cancelar.
  const cancellable = busy !== "saving";
  return (
    <div className="space-y-4 rounded-card border border-border bg-surface-card p-6" role="status" aria-live="polite">
      <div>
        <p className="text-md font-medium">{copy.title}</p>
        <p className="text-base text-text-secondary">{copy.detail}</p>
        {note && <p className="mt-1 text-base text-text-secondary">{note}</p>}
        {busy === "analyzing" && seconds >= 10 && (
          <p className="mt-2 text-base text-text-secondary">
            Seguimos trabajando ({seconds} s). Los libros grandes pueden tardar hasta un par de minutos.
          </p>
        )}
      </div>
      <div className="space-y-2" aria-hidden="true">
        <div className="h-3 w-3/4 animate-pulse rounded-btn bg-pill-bg motion-reduce:animate-none" />
        <div className="h-3 w-1/2 animate-pulse rounded-btn bg-pill-bg motion-reduce:animate-none" />
        <div className="h-3 w-2/3 animate-pulse rounded-btn bg-pill-bg motion-reduce:animate-none" />
      </div>
      {cancellable ? (
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
      ) : (
        <p className="text-base text-text-secondary">No cierres esta pestaña hasta que termine.</p>
      )}
    </div>
  );
}

type Conflict = { metric_id?: string; period?: string; cells?: string[]; values?: number[] };

function ErrorPanel({
  error,
  nameOf,
  onRetry,
  onReanalyze,
  onRestart,
  onLeave,
  restartLabel,
  hideRestart,
  onBackToReview,
  focusOnShow,
}: {
  error: { message: string; retryable: boolean; needsReanalysis: boolean; forbidden?: boolean; code: string; detail?: Record<string, unknown> };
  nameOf: (id: string) => string;
  onRetry: () => void;
  onReanalyze: () => void;
  onRestart: () => void;
  onLeave: () => void;
  restartLabel: string;
  // En la pantalla de subida "empezar de nuevo" es lo mismo que volver a elegir un archivo.
  hideRestart?: boolean;
  // Error al armar el resumen o al guardar: se puede volver a la revisión sin perder ninguna respuesta.
  onBackToReview?: () => void;
  // Aparece lejos del título: se mueve el foco y la vista hasta el aviso.
  focusOnShow?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusOnShow) return;
    panelRef.current?.focus();
    panelRef.current?.scrollIntoView?.({ block: "center" });
  }, [focusOnShow, error.message]);
  const conflicts = error.code === "conflicting_values" && Array.isArray(error.detail?.conflicts) ? (error.detail!.conflicts as Conflict[]) : [];
  if (error.code === "ai_feature_locked") {
    return (
      <div ref={panelRef} tabIndex={-1} className="space-y-3 outline-none">
        <PremiumLockedNotice />
        <Button type="button" variant="secondary" onClick={onLeave}>Volver a fuentes de datos</Button>
      </div>
    );
  }
  return (
    <div ref={panelRef} tabIndex={-1} role="alert" className="space-y-3 rounded-card border border-danger bg-danger-subtle p-4 outline-none">
      <p className="text-base font-medium text-danger">{error.message}</p>
      {conflicts.length > 0 && (
        <ul className="space-y-1 text-base text-text-secondary">
          {conflicts.slice(0, 5).map((c, i) => (
            <li key={`${c.metric_id}-${c.period}-${i}`}>
              {c.metric_id ? nameOf(c.metric_id) : "Métrica"}, {c.period}: {(c.values ?? []).map((v) => v.toLocaleString("es-AR")).join(", ")} (celdas {(c.cells ?? []).join(", ")})
            </li>
          ))}
          {conflicts.length > 5 && <li>Y {conflicts.length - 5} más.</li>}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {error.forbidden ? (
          // Sin permiso, reintentar no cambia nada: la salida es volver a un lugar concreto.
          <Button variant="primary" type="button" onClick={onLeave}>Volver a fuentes de datos</Button>
        ) : (
          <>
            {error.needsReanalysis ? (
              <Button variant="primary" type="button" onClick={onReanalyze}>Volver a analizar</Button>
            ) : (
              error.retryable && <Button variant="primary" type="button" onClick={onRetry}>Probar de nuevo</Button>
            )}
            {onBackToReview ? (
              <Button type="button" variant="secondary" onClick={onBackToReview}>Volver a revisar</Button>
            ) : hideRestart ? (
              <p className="self-center text-base text-text-secondary">Elige otro archivo aquí abajo.</p>
            ) : (
              <Button type="button" variant="secondary" onClick={onRestart}>{restartLabel}</Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// Antes de pedir la URL de subida: tipo y tamaño con el mismo validador y los mismos mensajes que el Data Room (M19).
// Después, esta pantalla solo lee .xlsx y .csv.
function validateFile(file: File): string | null {
  const shared = validateUploadFile(file);
  if (shared) return shared;
  const name = file.name.toLowerCase();
  if (!name.endsWith(".xlsx") && !name.endsWith(".csv")) return "Por ahora leemos archivos .xlsx o .csv. Guarda tu planilla en uno de esos formatos y súbela de nuevo.";
  if (file.size === 0) return "El archivo está vacío. Elige uno que tenga datos.";
  return null;
}

export function WorkbookConnectFlow({ companyId, metrics: catalog, google, onDone, onCancel, onMetricsChanged }: Props) {
  const flow = useWorkbookConnect(companyId);
  const { state } = flow;
  const lastFile = useRef<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Lo que informan las tarjetas de la revisión: vale solo para el análisis en pantalla.
  const [extraNeeding, setExtraNeedingState] = useState<{ seq: number; map: Record<string, boolean> }>({ seq: 0, map: {} });
  const seqRef = useRef(0);
  seqRef.current = state.analysisSeq;
  const setExtraNeeding = useCallback((id: string, needs: boolean) => {
    setExtraNeedingState((prev) => {
      const same = prev.seq === seqRef.current;
      if (same && prev.map[id] === needs) return prev;
      return { seq: seqRef.current, map: { ...(same ? prev.map : {}), [id]: needs } };
    });
  }, []);
  const [query, setQuery] = useState("");

  // Métricas creadas desde esta pantalla: quedan disponibles al instante, sin esperar a recargar el catálogo.
  const [created, setCreated] = useState<MetricDef[]>([]);
  const [newMetric, setNewMetric] = useState<{ defaultName: string; done: (id: string) => void; preset?: MetricPreset } | null>(null);
  const [undoOpen, setUndoOpen] = useState(false);
  const [undone, setUndone] = useState<UndoWorkbookResponse | null>(null);
  const metrics = useMemo(() => [...catalog, ...created.filter((c) => !catalog.some((m) => m.id === c.id))], [catalog, created]);
  const inputMetrics = useMemo(() => metrics.filter((m) => m.metric_type === "input"), [metrics]);
  const byId = useMemo(() => new Map(metrics.map((m) => [m.id, m])), [metrics]);
  const unitOf = useCallback((id: string) => byId.get(id)?.unit ?? null, [byId]);
  const nameOf = useCallback((id: string) => byId.get(id)?.name ?? id, [byId]);

  // Una planilla de Google elegida antes arranca sola, una única vez.
  const started = useRef(false);
  useEffect(() => {
    if (google && !started.current) {
      started.current = true;
      void flow.chooseGoogle(google.accountId, google.spreadsheetId, google.name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [google]);

  // Al cambiar de pantalla el foco va al título, para teclado y lectores de pantalla.
  // También al terminar una espera: el botón que se usó ya no existe y el foco no puede quedar perdido.
  useEffect(() => {
    headingRef.current?.focus();
  }, [state.stage, state.busy]);

  // Cerrar la pestaña a mitad de camino pierde el avance: se avisa.
  const inProgress = state.stage !== "pick" && state.stage !== "done";
  useEffect(() => {
    if (!inProgress && !state.busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [inProgress, state.busy]);

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    const problem = validateFile(file);
    setFileError(problem);
    if (problem) return;
    lastFile.current = file;
    void flow.chooseFile(file);
  };

  const restart = () => {
    // Una planilla de Google se elige afuera: "empezar de nuevo" vuelve a esa lista.
    if (google) return cancelAll();
    lastFile.current = null;
    setFileError(null);
    setExtraNeedingState({ seq: 0, map: {} });
    setQuery("");
    setUndone(null);
    setUndoOpen(false);
    flow.reset();
  };

  const cancelAll = () => {
    flow.reset();
    onCancel();
  };

  // Repite exactamente el paso que falló, no el de la pantalla en la que quedó el usuario.
  const retry = () => {
    switch (state.error?.step) {
      case "check":
        return void flow.preview();
      case "save":
        return void flow.save();
      case "analyze":
        return void flow.analyze({ force: true });
      case "read":
      case "upload":
      default:
        if (google) return void flow.chooseGoogle(google.accountId, google.spreadsheetId, google.name);
        if (lastFile.current) return void flow.chooseFile(lastFile.current);
    }
  };

  const reanalyze = () => {
    flow.goto("sheets");
    void flow.analyze({ force: true });
  };

  const assignable = useMemo(() => new Set(inputMetrics.map((m) => m.id)), [inputMetrics]);
  const needsDecisionIds = useMemo(() => {
    const ids = new Set<string>();
    const reported = extraNeeding.seq === state.analysisSeq ? extraNeeding.map : {};
    for (const f of state.analysis?.findings ?? []) {
      // Si la tarjeta está en pantalla, manda lo que ella informa; si no, lo que se propone cargar.
      const extra = reported[f.finding_id] ?? readyNeedsDecision(f, assignable, unitOf);
      if (f.needs_confirmation || extra) ids.add(f.finding_id);
    }
    return ids;
  }, [state.analysis, state.analysisSeq, assignable, unitOf, extraNeeding]);

  // Cuando no queda nada por confirmar, "qué se va a guardar" se calcula solo y aparece abajo.
  // Cada cambio de una respuesta lo descarta y lo recalcula (con una pausa corta para no repetir llamadas).
  const pendingCount = useMemo(() => [...needsDecisionIds].filter((id) => !(id in state.answers)).length, [needsDecisionIds, state.answers]);
  const { preview } = flow;
  useEffect(() => {
    if (state.stage !== "review" || !state.analysis || state.busy || state.previewing || state.dryRun || state.error) return;
    if (state.analysis.findings.length === 0 || pendingCount > 0) return;
    const t = setTimeout(() => void preview(), 350);
    return () => clearTimeout(t);
  }, [state.stage, state.analysis, state.busy, state.previewing, state.dryRun, state.error, pendingCount, preview]);

  // Un error al armar el resumen o al guardar se muestra pegado al resumen: ahí está mirando el usuario.
  const errorBesideSummary = !!state.error && state.stage === "review" && (state.error.step === "check" || state.error.step === "save");
  // Foco en el resumen solo cuando el usuario acaba de resolver meses incompletos desde él.
  const summaryFocusRef = useRef(false);

  const reviewCtx: ReviewContext = {
    inputMetrics,
    allMetrics: metrics,
    unitOf,
    nameOf,
    decisions: state.answers,
    onAnswer: flow.answer,
    busy: !!state.busy,
    onTreatAsList: (f) => flow.reread(mergeManualRegions(state.manualRegions, tableRegionFor(f))),
    onManualRegion: (region) => flow.reread(mergeManualRegions(state.manualRegions, region)),
    requestNewMetric: (defaultName, done, preset) => setNewMetric({ defaultName, done, preset }),
    readAsFor: (f) => manualKindFor(state.manualRegions, f),
    onReadAs: (f, kind) => flow.reread(setReadAs(state.manualRegions, f, kind)),
    setExtraNeeding,
  };

  const shownSheets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? state.sheets.filter((sh) => sh.name.toLowerCase().includes(q)) : state.sheets;
  }, [state.sheets, query]);

  const busy = state.busy;
  const titles: Record<ConnectStage, { title: string; text: string }> = {
    pick: { title: "Conecta tu planilla", text: "Sube el archivo tal cual lo tienes. Leemos todas las hojas y te mostramos qué encontramos. Tú solo revisas lo que no tengamos seguro." },
    sheets: { title: "Elige qué hojas analizar", text: `${state.source?.fileName ?? ""} tiene ${state.sheets.length} ${state.sheets.length === 1 ? "hoja" : "hojas"}. Analiza solo las que tengan datos que necesitas. Las demás no se leen ni se cargan.` },
    review: { title: "Revisa lo que encontramos", text: state.source?.fileName ?? "" },
    done: { title: "Datos cargados", text: "" },
  };
  const connected = state.applied?.metrics_connected ?? [];
  const valuesLoaded = connected.reduce((n, m) => n + (m.periods_loaded ?? 0), 0);
  if (connected.length > 0) {
    titles.done.text = `Guardamos ${connected.length} ${connected.length === 1 ? "métrica" : "métricas"} con ${valuesLoaded.toLocaleString("es-AR")} ${valuesLoaded === 1 ? "valor" : "valores"}.`;
  }
  const head = titles[state.stage];

  const appliedDatasets = state.applied?.datasets ?? [];
  const failedDatasets = appliedDatasets.filter((d) => !!d.reason || (d.rows_rejected ?? 0) > 0);

  return (
    <div className="mx-auto max-w-page-narrow space-y-5">
      <div className="space-y-1">
        <h2 ref={headingRef} tabIndex={-1} className="break-words text-lg font-medium tracking-heading outline-none">
          {head.title}
        </h2>
        {head.text && <p className="break-words text-base text-text-secondary">{head.text}</p>}
      </div>
      <Stepper stage={state.stage} />

      {state.error && !errorBesideSummary && (
        <ErrorPanel
          // Un .csv irregular (título arriba, filas más cortas) no está "dañado": se explica qué revisar.
          error={
            state.error.code === "unreadable_file" && lastFile.current?.name.toLowerCase().endsWith(".csv")
              ? { ...state.error, message: "No pudimos leer el .csv. Revisa que todas las filas tengan la misma cantidad de columnas y que no haya texto suelto arriba de los encabezados, o guárdalo como .xlsx y súbelo de nuevo." }
              : state.error
          }
          hideRestart={state.stage === "pick" && !google}
          nameOf={nameOf}
          onRetry={retry}
          onReanalyze={reanalyze}
          onRestart={restart}
          onLeave={cancelAll}
          restartLabel={google ? "Elegir otra planilla" : "Empezar de nuevo"}
        />
      )}

      {busy && (
        <BusyPanel
          busy={busy}
          note={busy === "analyzing" && state.sheets.length === 1 ? `Analizando la hoja ${state.sheets[0].name}, es la única del archivo.` : undefined}
          // Cortar un análisis vuelve a la pantalla anterior; subir o leer vuelve al inicio.
          onCancel={busy === "analyzing" ? flow.cancelBusy : restart}
        />
      )}

      {!busy && state.stage === "pick" && (
        <div className="space-y-4">
          <AiCreditsIndicator />
          <StorageNotice />
          <div
            onClick={(e) => {
              // Toda la zona abre el selector; el botón ya lo hace solo.
              if (!(e.target as HTMLElement).closest("button")) fileInput.current?.click();
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={(e) => {
              // Pasar por encima de un hijo no es salir de la zona.
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              pickFile(e.dataTransfer.files?.[0]);
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center gap-3 rounded-card border-2 border-dashed bg-surface-card px-6 py-12 text-center transition-colors",
              dragging ? "border-text bg-pill-bg" : "border-border"
            )}
          >
            <UploadCloud size={36} strokeWidth={1.5} className="text-text-secondary" aria-hidden="true" />
            <p className="text-md font-medium">Suelta tu planilla aquí</p>
            <p className="text-base text-text-secondary">.xlsx o .csv, hasta 60 MB</p>
            <input
              ref={fileInput}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.csv,text/csv"
              className="hidden"
              onChange={(e) => {
                pickFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button variant="primary" type="button" onClick={() => fileInput.current?.click()}>
              Elegir archivo
            </Button>
          </div>
          {fileError && (
            <p role="alert" className="rounded-btn border border-danger bg-danger-subtle p-3 text-base text-danger">
              {fileError}
            </p>
          )}
          <ul className="space-y-1 text-base text-text-secondary">
            <li>Los valores salen siempre de tus celdas, nunca los inventamos.</li>
            <li>Si algo no está claro, te lo preguntamos antes de guardar.</li>
          </ul>
          <Button type="button" variant="ghost" onClick={cancelAll}>
            Cancelar
          </Button>
        </div>
      )}

      {!busy && state.stage === "sheets" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-base font-medium" aria-live="polite">
              Se van a analizar {state.selected.length} de {state.sheets.length} {state.sheets.length === 1 ? "hoja" : "hojas"}
            </p>
            <div className="flex gap-1">
              <Button type="button" variant="ghost" size="sm" onClick={() => flow.setSelected(state.sheets.filter((s) => state.selected.includes(s.name) || shownSheets.some((v) => v.name === s.name)).map((s) => s.name))}>
                {query ? "Elegir las que se ven" : "Elegir todas"}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => flow.setSelected(state.selected.filter((n) => !shownSheets.some((v) => v.name === n)))}>
                {query ? "Quitar las que se ven" : "Ninguna"}
              </Button>
            </div>
          </div>
          {state.sheets.length >= 30 && (
            <div className="space-y-1">
              <label htmlFor="sheet-query" className="text-base font-medium">Buscar hoja</label>
              <input
                id="sheet-query"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoComplete="off"
                className={cn(SELECT_CLASS, "block w-full sm:w-surface-sm")}
              />
            </div>
          )}
          {state.sheets.length === 0 && (
            <p className="rounded-card border border-border bg-surface-card p-4 text-base text-text-secondary">
              No encontramos hojas en este archivo. Prueba con otro archivo.
            </p>
          )}
          {state.sheets.length > 0 && shownSheets.length === 0 && (
            <p role="status" className="rounded-card border border-border bg-surface-card p-4 text-base text-text-secondary">
              Ninguna hoja se llama así. Limpia la búsqueda para ver todas.{" "}
              <Button type="button" variant="ghost" size="sm" onClick={() => setQuery("")}>
                Limpiar búsqueda
              </Button>
            </p>
          )}
          <div role="group" aria-label="Hojas del archivo" className="max-h-list divide-y divide-border overflow-y-auto rounded-card border border-border bg-surface-card empty:hidden">
            {shownSheets.map((s) => {
              const checked = state.selected.includes(s.name);
              const hidden = s.state !== "visible";
              return (
                <label key={s.name} className={cn("flex min-h-btn-lg cursor-pointer items-center gap-4 px-4 py-3", hidden && "bg-surface-sidebar")}>
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0"
                    checked={checked}
                    onChange={() => flow.setSelected(checked ? state.selected.filter((n) => n !== s.name) : [...state.selected, s.name])}
                  />
                  <span className="min-w-0 flex-1 text-base">
                    <span className="break-words font-medium">{s.name}</span>
                    {s.rows != null && s.cols != null && (
                      <span className="block text-xs text-text-secondary">
                        {s.rows.toLocaleString("es-AR")} {s.rows === 1 ? "fila" : "filas"}, {s.cols.toLocaleString("es-AR")} {s.cols === 1 ? "columna" : "columnas"}
                      </span>
                    )}
                  </span>
                  {hidden && <span className="shrink-0 rounded-full bg-pill-bg px-3 py-1 text-xs font-medium text-pill-text">Oculta</span>}
                </label>
              );
            })}
          </div>
          <p className="text-base text-text-secondary">
            Las hojas ocultas vienen sin marcar. Si todos tus datos ya están en una sola lista, elige solo esa. Puedes sumar las otras cuando quieras.
          </p>
          <div className="space-y-1">
            <label htmlFor="locale" className="text-base font-medium">Formato de fechas y números</label>
            <select
              id="locale"
              value={state.locale}
              onChange={(e) => flow.setLocale(e.target.value as WorkbookLocale)}
              className={cn(SELECT_CLASS, "block w-full sm:w-surface-sm")}
            >
              <option value="es-AR">Argentina: día/mes y 1.000,50</option>
              <option value="en-US">Estados Unidos: mes/día y 1,000.50</option>
            </select>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <Button type="button" variant="secondary" onClick={restart}>{google ? "Elegir otra planilla" : "Cambiar archivo"}</Button>
            <Button variant="primary" type="button" onClick={() => void flow.analyze()} disabled={state.selected.length === 0}>
              {state.selected.length === 0 ? "Elige al menos una hoja" : `Analizar ${state.selected.length} ${state.selected.length === 1 ? "hoja" : "hojas"}`}
            </Button>
          </div>
        </div>
      )}

      {/* La revisión sigue montada (oculta) mientras se guarda: así lo que el usuario
          eligió en cada tarjeta no se pierde si el guardado falla. */}
      {state.analysis && state.stage === "review" && (
        <div className="space-y-5">
          <div hidden={busy !== null}>
            <ReviewStep
              key={state.analysisSeq}
              analysis={state.analysis}
              ctx={reviewCtx}
              busy={false}
              needsDecisionIds={needsDecisionIds}
              onRetryAi={() => void flow.analyze({ force: true })}
              onBack={() => (state.sheets.length > 1 ? flow.goto("sheets") : restart())}
            />
          </div>
          {!busy && errorBesideSummary && state.error && (
            <ErrorPanel
              error={state.error}
              focusOnShow
              nameOf={nameOf}
              onRetry={retry}
              onReanalyze={reanalyze}
              onRestart={restart}
              onLeave={cancelAll}
              onBackToReview={() => flow.goto("review")}
              restartLabel={google ? "Elegir otra planilla" : "Empezar de nuevo"}
            />
          )}
          {!busy && state.previewing && (
            <p role="status" className="rounded-card border border-border bg-surface-card p-4 text-base text-text-secondary">
              Preparando lo que se va a guardar. Todavía no se guarda nada.
            </p>
          )}
          {!busy && !state.previewing && !state.error && pendingCount === 0 && state.dryRun && (
            <SummaryStep
              result={state.dryRun}
              nameOf={nameOf}
              busy={false}
              onSave={() => void flow.save()}
              focusOnMount={summaryFocusRef.current}
              onFocused={() => {
                summaryFocusRef.current = false;
              }}
              onResolvePartial={(mode) => {
                summaryFocusRef.current = true;
                flow.resolvePartial(mode, assignable);
              }}
            />
          )}
        </div>
      )}

      <NewMetricDialog
        open={newMetric !== null}
        defaultName={newMetric?.defaultName ?? ""}
        preset={newMetric?.preset}
        onOpenChange={(o) => !o && setNewMetric(null)}
        canUseExisting={(id) => assignable.has(id)}
        onUseExisting={(id) => newMetric?.done(id)}
        onCreate={async (input: NewMetricInput) => {
          const metric = await createInputMetric(companyId, { ...input, metricId: newMetric?.preset?.metricId, category: newMetric?.preset?.category }, metrics);
          setCreated((prev) => [...prev, metric]);
          newMetric?.done(metric.id);
          onMetricsChanged?.();
        }}
      />

      {!busy && state.stage === "done" && state.applied && (
        <div className="space-y-5">
          {state.applied.status === "applied_with_errors" && (
            <p role="alert" className="rounded-card border border-warning-border bg-warning-subtle p-4 text-base">
              Se guardó casi todo, pero un listado no se pudo cargar. Revisa abajo cuál fue.
            </p>
          )}
          <section className="overflow-hidden rounded-card border border-border bg-surface-card">
            <h3 className="border-b border-border p-4 text-base font-medium text-text-secondary">Lo que se cargó</h3>
            {connected.length === 0 && appliedDatasets.length === 0 ? (
              <p className="p-4 text-base text-text-secondary">No se cargó ningún valor nuevo: todo ya estaba igual en tu cuenta.</p>
            ) : (
              <ul className="divide-y divide-border text-base">
                {connected.map((m) => (
                  <li key={m.metric_id} className="flex flex-wrap justify-between gap-2 px-4 py-3">
                    <span className="min-w-0 break-words font-medium">{nameOf(m.metric_id)}</span>
                    <span className="text-text-secondary">
                      {periodRangeLabel(m.first_period, m.last_period)} · {m.periods_loaded} {m.periods_loaded === 1 ? "valor" : "valores"}
                    </span>
                  </li>
                ))}
                {appliedDatasets.map((d) => (
                  <li key={d.finding_id} className="flex flex-wrap justify-between gap-2 px-4 py-3">
                    <span className="min-w-0 break-words font-medium">{d.sheet} (listado)</span>
                    <span className="text-text-secondary">{(d.rows_processed ?? d.rows ?? 0).toLocaleString("es-AR")} filas guardadas</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {(state.applied.metrics_created ?? []).length > 0 && (
            <section className="rounded-card border border-border bg-surface-card p-4 text-base">
              <h3 className="text-base font-medium text-text-secondary">Métricas nuevas</h3>
              <ul className="mt-2 space-y-1">
                {(state.applied.metrics_created ?? []).map((m) => (
                  <li key={m.metric_id} className="break-words">
                    {m.name}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-text-secondary">Las creó esta carga. Las encuentras en Métricas.</p>
            </section>
          )}
          {state.applied.kpi_message && (
            <p className="rounded-card border border-border bg-surface-sidebar p-4 text-base text-text-secondary">{state.applied.kpi_message}</p>
          )}
          {state.applied.idempotent && state.applied.undo_status === "partial" && (
            <p role="status" className="rounded-card border border-warning-border bg-warning-subtle p-4 text-base">
              Esta carga ya se había aplicado y se deshizo en parte. Revisa el historial de cargas para ver qué quedó.
            </p>
          )}
          {undone && (
            <p role="status" className="rounded-card border border-border bg-surface-sidebar p-4 text-base">
              {undone.status === "partial"
                ? `Deshicimos la carga en parte: ${undone.restored + undone.deleted} valores revertidos, ${undone.skipped_total} se quedan como están.`
                : `Carga deshecha: ${undone.restored + undone.deleted} valores revertidos.`}
            </p>
          )}
          {failedDatasets.length > 0 && (
            <ul className="space-y-1 rounded-card border border-danger bg-danger-subtle p-4 text-base text-danger">
              {failedDatasets.map((d) => (
                <li key={d.finding_id}>{d.sheet}: {d.reason ?? "no se pudo guardar"}</li>
              ))}
            </ul>
          )}
          {(state.applied.notes ?? []).length > 0 && (
            <section className="rounded-card border border-border bg-surface-card p-4 text-base text-text-secondary">
              {(state.applied.notes ?? []).map((n) => <p key={n}>{n}</p>)}
            </section>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {state.applied.confirmation_id && state.applied.status !== "idempotent" && !state.applied.idempotent && (!undone || undone.status === "partial") && (
              <Button type="button" variant="ghost" onClick={() => setUndoOpen(true)}>
                Deshacer esta carga
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={restart}>
              <FileSpreadsheet size={14} aria-hidden="true" />
              Conectar otra planilla
            </Button>
            <Button variant="primary" type="button" onClick={() => onDone(state.applied!)}>Ver fuentes de datos</Button>
          </div>
          {state.applied.confirmation_id && (
            <UndoImportDialog
              companyId={companyId}
              importLogId={state.applied.confirmation_id}
              open={undoOpen}
              onOpenChange={setUndoOpen}
              onUndone={setUndone}
              nameOf={nameOf}
            />
          )}
        </div>
      )}
    </div>
  );
}
