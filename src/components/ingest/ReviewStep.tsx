import { isWorkbookCreditCode } from "@/lib/aiCredits";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ds";
import { cn } from "@/lib/utils";
import type { MetricDef } from "@/lib/metrics";
import { presetValueType, type MetricPreset } from "@/lib/workbookMetrics";
import type { MetricSuggestion } from "@/lib/metricSuggestions";
import { MetricPicker } from "@/components/ingest/MetricPicker";
import type { ManualRegion } from "@/lib/workbookIngest";
import type { ReadAs } from "@/lib/workbookDecisions";
import { normalizeExcludedRowReason, normalizePartialReason } from "@/lib/workbookReasons";
import type {
  AnalyzeWorkbookResponse,
  DatasetFinding,
  ExcludedRows,
  Finding,
  FindingDecision,
  MonthlyValue,
  PercentScale,
  ScalarFinding,
  SeriesFinding,
  SeriesMetric,
} from "@/lib/workbookAnalysis";
import {
  absoluteFor,
  assignedProposals,
  choiceKey,
  datasetConflicts,
  datasetDecision,
  datasetNeedsSign,
  datasetSums,
  datasetProposals,
  formatNumber,
  hasMixedPercentScale,
  initialDatasetPlan,
  partialPeriods,
  type DatasetChoice,
  type DatasetPlan,
  type DatasetProposal,
  duplicatePeriods,
  initialSeriesChoices,
  isValidPeriod,
  isValidRange,
  needsPercentScale,
  needsYear,
  parseYear,
  periodLabel,
  scalarDecision,
  seriesAssignedCount,
  seriesDecision,
  skipDecision,
  type MetricChoices,
} from "@/lib/workbookDecisions";

const SELECT_CLASS =
  "min-h-btn-lg w-full rounded-btn border border-border-control bg-bg px-3 text-base focus-visible:outline-none focus-visible:shadow-focus";

const NEW_METRIC = "__new_metric__";

const SCENARIO_LABEL: Record<string, string> = { budget: "Presupuesto", forecast: "Forecast" };

const num = formatNumber;
// Períodos que se ven por fila. El resto se carga igual: el aviso de abajo lo dice.
const PREVIEW_PERIODS = 6;

export type ReviewContext = {
  inputMetrics: MetricDef[];
  // Todas las métricas de la empresa (también las que se calculan solas). Sin esto se usan las de carga.
  allMetrics?: MetricDef[];
  unitOf: (metricId: string) => string | null;
  nameOf: (metricId: string) => string;
  decisions: Record<string, FindingDecision>;
  onAnswer: (findingId: string, decision: FindingDecision | null) => void;
  // Un hallazgo listo pasa a exigir respuesta si el usuario elige un porcentaje.
  setExtraNeeding: (findingId: string, needs: boolean) => void;
  // Relee la zona del hallazgo como listado de filas.
  onTreatAsList: (f: Finding) => void;
  // Releer una zona que el usuario marca a mano (salida cuando la lectura no alcanza).
  onManualRegion: (region: ManualRegion) => void;
  // Abre "Crear métrica" y devuelve el id nuevo para dejarlo elegido en la fila.
  requestNewMetric: (defaultName: string, done: (metricId: string) => void, preset?: MetricPreset) => void;
  // Cómo se lee cada zona y cómo cambiarlo (o volver a la lectura automática).
  readAsFor: (f: Finding) => ReadAs;
  onReadAs: (f: Finding, kind: ReadAs) => void;
  busy: boolean;
};

const READ_AS_OPTIONS: { value: ReadAs; label: string }[] = [
  { value: "auto", label: "Automático (como lo entendimos)" },
  { value: "table", label: "Listado de filas" },
  { value: "grid", label: "Cuadrícula por período" },
  { value: "scalar", label: "Un valor suelto" },
];

// Si no coincide con lo que tenés en la planilla, se puede leer de otra forma.
function ReadAsControl({ f, ctx }: { f: Finding; ctx: ReviewContext }) {
  const id = `readas-${f.finding_id}`;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs font-medium">Cómo leer esta zona</label>
      <select id={id} className={SELECT_CLASS} value={ctx.readAsFor(f)} disabled={ctx.busy} onChange={(e) => ctx.onReadAs(f, e.target.value as ReadAs)}>
        {READ_AS_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <p className="text-xs text-text-secondary">Al cambiarlo, volvemos a leer esa zona y se reinician sus confirmaciones.</p>
    </div>
  );
}

function Badge({ tone, children }: { tone: "pending" | "done" | "info"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium",
        tone === "pending" && "bg-warning-subtle text-text",
        tone === "done" && "bg-success-subtle text-success",
        tone === "info" && "bg-pill-bg text-pill-text"
      )}
    >
      {tone === "pending" && <AlertTriangle size={12} aria-hidden="true" />}
      {tone === "done" && <CheckCircle2 size={12} aria-hidden="true" />}
      {children}
    </span>
  );
}

// La sugerencia por nombre se explica en la fila (con el nombre de la métrica).
// El backend manda las mismas advertencias en `question` y en `concerns`: se
// muestra cada texto una sola vez y sin repetir lo que ya dicen las advertencias.
export function visibleConcernTexts(f: Pick<Finding, "question" | "concerns">): string[] {
  const concerns = f.concerns.filter((c) => c.code !== "ai_suggestion").map((c) => c.message);
  let rest = f.question ?? "";
  for (const c of f.concerns) if (c.message) rest = rest.split(c.message).join(" ");
  rest = rest.replace(/\s+/g, " ").trim();
  const extra = rest && !/(^|[^A-Za-z])IA([^A-Za-z]|$)/.test(rest) && rest.length > 3 ? [rest] : [];
  const seen = new Set<string>();
  return [...concerns, ...extra].filter((t) => {
    const k = t.trim();
    if (!k || seen.has(k)) return false;
    // una advertencia ya contenida en otra más larga es la misma
    if ([...seen].some((o) => o.includes(k))) return false;
    seen.add(k);
    return true;
  });
}

function ConcernList({ f, hide }: { f: Finding; hide?: RegExp }) {
  const texts = visibleConcernTexts(f).filter((t) => !hide || !hide.test(t));
  if (texts.length === 0) return null;
  return (
    <div className="space-y-1 text-base text-text-secondary" aria-live="polite">
      {texts.map((t) => (
        <p key={t}>{t}</p>
      ))}
    </div>
  );
}

function ScaleChoice({
  name,
  value,
  onChange,
  disabled,
  mixed,
}: {
  name: string;
  value: PercentScale | undefined;
  onChange: (v: PercentScale) => void;
  disabled?: boolean;
  mixed?: boolean;
}) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-base font-medium">
        {mixed ? "Los porcentajes de esta zona vienen con escalas mezcladas. ¿Cómo leemos los números?" : "Esta métrica es un porcentaje. ¿Cómo viene el número?"}
      </legend>
      {(
        [
          ["percent", "Ej. 72 significa 72% (de 0 a 100)"],
          ["fraction", "Ej. 0,72 significa 72% (de 0 a 1)"],
        ] as const
      ).map(([v, label]) => (
        <label key={v} className="flex min-h-btn-lg items-center gap-2 text-base">
          <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} disabled={disabled} className="h-4 w-4" />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

function MetricSelect({
  id,
  label,
  value,
  onChange,
  metrics,
  suggestions,
  emptyLabel,
  disabled,
  onCreateNew,
}: {
  disabled?: boolean;
  onCreateNew?: (done: (metricId: string) => void) => void;
  id: string;
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
  metrics: MetricDef[];
  suggestions?: MetricSuggestion[];
  emptyLabel: string;
}) {
  return <MetricPicker {...{ id, label, value, onChange, metrics, suggestions, emptyLabel, disabled, onCreateNew }} />;
}

function CardShell({ f, answered, ctx, required = f.needs_confirmation, children }: { f: Finding; answered: boolean; ctx: ReviewContext; required?: boolean; children: React.ReactNode }) {
  const pending = required && !answered;
  return (
    <div className={cn("rounded-card border bg-surface-card p-4 space-y-3", pending ? "border-warning-border" : "border-border")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="break-all text-xs text-text-secondary">{f.region_ref.range}</span>
        {/* Solo se muestra lo que falta: lo resuelto y el porcentaje de confianza no piden ninguna acción (D49). */}
        {pending && <Badge tone="pending">Falta tu respuesta</Badge>}
      </div>
      {children}
      <ReadAsControl f={f} ctx={ctx} />
    </div>
  );
}

function AnswerBar({
  f,
  required = f.needs_confirmation,
  answered,
  canConfirm,
  blockedReason,
  onConfirm,
  onSkip,
  onChange,
}: {
  f: Finding;
  required?: boolean;
  answered: boolean;
  canConfirm: boolean;
  blockedReason?: string;
  onConfirm: () => void;
  onSkip?: () => void;
  onChange: () => void;
}) {
  if (!required) return null;
  if (answered) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={onChange}>
        Cambiar respuesta
      </Button>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" type="button" onClick={onConfirm} disabled={!canConfirm}>
          Confirmar
        </Button>
        {onSkip && (
          <Button type="button" variant="secondary" onClick={onSkip}>
            No cargar esto
          </Button>
        )}
      </div>
      {!canConfirm && blockedReason && <p className="text-xs text-text-secondary">{blockedReason}</p>}
    </div>
  );
}

// Meses sin año: se pide el año antes de guardar. Dos atajos (este año y el anterior) y un campo para otro.
function YearChoice({ name, value, onChange }: { name: string; value: string; onChange: (v: string) => void }) {
  const thisYear = new Date().getFullYear();
  const valid = value === "" || parseYear(value) !== null;
  return (
    <fieldset className="space-y-2">
      <legend className="text-base font-medium">¿De qué año son estos meses?</legend>
      <p className="text-xs text-text-secondary">Tu planilla trae los meses sin año, por ejemplo ene, feb, mar. Indica el año para cargarlos.</p>
      <div className="flex flex-wrap items-center gap-2">
        {[thisYear - 1, thisYear].map((y) => (
          <Button key={y} type="button" variant={value === String(y) ? "secondary" : "ghost"} aria-pressed={value === String(y)} onClick={() => onChange(String(y))}>
            {y}
          </Button>
        ))}
        <label className="flex items-center gap-2 text-base">
          <span>Otro año</span>
          <input
            name={name}
            type="number"
            inputMode="numeric"
            min={1990}
            max={2100}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={!valid}
            aria-label="Año de los meses de la planilla"
            className="control-h w-field-sm rounded-btn border border-border-control bg-bg px-3 text-base focus-visible:outline-none focus-visible:shadow-focus"
          />
        </label>
      </div>
      {!valid && <p role="alert" className="text-xs text-danger">Escribe un año entre 1990 y 2100.</p>}
    </fieldset>
  );
}

// Los motivos de los valores sin dato de una fila, sin repetir el mismo texto.
function issueMessages(m: SeriesMetric): string[] {
  return Array.from(new Set(m.rows.filter((r) => r.value == null && r.issue_message).map((r) => r.issue_message as string)));
}

// Filas que la lectura dejó afuera (totales, fórmulas sin resultado): se listan con su motivo, como las trae el backend.
function ExcludedRowsNote({ rows }: { rows?: ExcludedRows[] }) {
  if (!rows || rows.length === 0) return null;
  return (
    <ul className="space-y-1 rounded-btn border border-border bg-surface-sidebar p-3 text-xs text-text-secondary" aria-label="Filas que dejamos afuera">
      {rows.map((e) => (
        <li key={e.reason} className="break-words">
          {e.count.toLocaleString("es-AR")} {e.count === 1 ? "fila" : "filas"} afuera: {e.label ?? EXCLUDED_REASON[normalizeExcludedRowReason(e.reason)] ?? "no se pudieron leer"}
          {e.rows && e.rows.length > 0 && ` (${e.rows.length === 1 ? "fila" : "filas"} ${e.rows.slice(0, 6).join(", ")}${e.rows.length > 6 ? "…" : ""})`}
        </li>
      ))}
    </ul>
  );
}

function SeriesCard({ f, ctx }: { f: SeriesFinding; ctx: ReviewContext }) {
  const answered = f.finding_id in ctx.decisions;
  const assignable = useMemo(() => new Set(ctx.inputMetrics.map((m) => m.id)), [ctx.inputMetrics]);
  const allMetrics = ctx.allMetrics ?? ctx.inputMetrics;
  const [choices, setChoices] = useState<MetricChoices>(() => initialSeriesChoices(f, assignable));
  const [scale, setScale] = useState<PercentScale | undefined>(undefined);
  const [yearRaw, setYearRaw] = useState("");
  const duplicates = useMemo(() => duplicatePeriods(f), [f]);
  const chosenIds = Object.values(choices);
  // El backend avisa cuando una fila trae porcentajes en dos escalas (0,04 y 3,5): hay que decir cómo leerlos antes de guardar.
  const mixedScale = hasMixedPercentScale(f) && seriesAssignedCount(choices) > 0;
  const wantsScale = needsPercentScale(chosenIds, ctx.unitOf) || mixedScale;
  const wantsYear = needsYear(f) && seriesAssignedCount(choices) > 0;
  const year = parseYear(yearRaw);
  const yearMissing = wantsYear && year === null;
  const allPeriods = useMemo(
    () => Array.from(new Set(f.metrics.flatMap((m) => m.rows.map((r) => r.period).filter((p): p is string => !!p)))).sort(),
    [f.metrics]
  );
  const periods = useMemo(() => allPeriods.slice(-PREVIEW_PERIODS), [allPeriods]);
  const hiddenPeriods = allPeriods.length - periods.length;
  const assigned = seriesAssignedCount(choices);
  // Una fila que la IA del backend asignó por su significado exige una confirmación explícita,
  // aunque el hallazgo venga como "listo": nunca se guarda una sugerencia que nadie vio.
  const aiSuggested = f.metrics.some((m) => m.match_basis === "ai" && !!m.suggested_metric_id && assignable.has(m.suggested_metric_id));
  const confirmFirst = f.needs_confirmation || aiSuggested;
  const needsDecision = confirmFirst || wantsScale || wantsYear;
  // Con varias filas por mes y una métrica asignada el backend rechaza el guardado
  // (valores distintos para el mismo mes): se bloquea hasta resolverlo.
  const blockedByDuplicates = duplicates.length > 0 && assigned > 0;
  const { setExtraNeeding } = ctx;
  useEffect(() => {
    setExtraNeeding(f.finding_id, !f.needs_confirmation && (wantsScale || wantsYear || blockedByDuplicates || aiSuggested));
  }, [setExtraNeeding, f.finding_id, f.needs_confirmation, wantsScale, wantsYear, blockedByDuplicates, aiSuggested]);

  const commit = (next: MetricChoices, nextScale: PercentScale | undefined, nextYear: number | null = year) => {
    const scaleNeeded = needsPercentScale(Object.values(next), ctx.unitOf) || (hasMixedPercentScale(f) && seriesAssignedCount(next) > 0);
    if (scaleNeeded && !nextScale) return ctx.onAnswer(f.finding_id, null);
    const yearNeeded = needsYear(f) && seriesAssignedCount(next) > 0;
    if (yearNeeded && !nextYear) return ctx.onAnswer(f.finding_id, null);
    ctx.onAnswer(f.finding_id, seriesDecision(f, next, scaleNeeded ? nextScale : undefined, yearNeeded ? (nextYear ?? undefined) : undefined));
  };

  const setChoice = (key: string, id: string | null) => {
    const next = { ...choices, [key]: id };
    setChoices(next);
    // Un hallazgo listo se actualiza solo; uno a confirmar espera el botón.
    if (!confirmFirst) commit(next, scale);
    else if (answered) ctx.onAnswer(f.finding_id, null);
  };

  return (
    <CardShell f={f} answered={answered} ctx={ctx} required={confirmFirst}>
      <div>
        <p className="text-base font-medium">
          {f.metrics.length} {f.metrics.length === 1 ? "dato" : "datos"} por período
        </p>
        <p className="break-words text-xs text-text-secondary">{f.confidence_basis}</p>
      </div>
      <ConcernList f={f} />
      {duplicates.length > 0 && (
        <div className="space-y-2 rounded-btn border border-warning-border bg-warning-subtle p-3">
          <p className="text-base font-medium">
            Hay varias filas para el mismo mes ({periodLabel(duplicates[0].period)}: {duplicates[0].count} filas). Parece un listado de movimientos, no una serie.
          </p>
          <p className="text-base text-text-secondary">
            Como serie, cada mes tendría varios valores y no se podría guardar. Como listado, se guardan todas las filas y se calculan totales por mes.
          </p>
          <Button variant="secondary" type="button" onClick={() => ctx.onTreatAsList(f)} disabled={ctx.busy}>
            Tratarlo como listado
          </Button>
        </div>
      )}
      <ExcludedRowsNote rows={f.excluded_rows} />
      {hiddenPeriods > 0 && (
        <p className="text-xs text-text-secondary">
          Se cargan los {allPeriods.length} períodos de tu planilla. Aquí ves los últimos {periods.length}.
        </p>
      )}
      {/* Filas apilables: en celular el selector va debajo, a ancho completo, y nada queda detrás de un scroll. */}
      <ul aria-label="Datos de tu planilla y dónde se cargan" className="divide-y divide-border border-t border-border">
        {f.metrics.map((m) => (
          <li key={choiceKey(m)} className="grid gap-3 py-3 sm:grid-cols-main-aside sm:items-start">
            <div className="min-w-0 space-y-2">
              <p className="break-words text-base">
                {m.label}
                {m.scenario && SCENARIO_LABEL[m.scenario] && (
                  <span className="ml-2 rounded-full bg-pill-bg px-2 py-1 text-xs text-pill-text">{SCENARIO_LABEL[m.scenario]}</span>
                )}
              </p>
              <dl className="flex flex-wrap gap-x-5 gap-y-2">
                {periods.map((p) => {
                  const row = m.rows.find((r) => r.period === p);
                  return (
                    <div key={p}>
                      <dt className="text-xs text-text-secondary">{periodLabel(p)}</dt>
                      <dd className={cn("m-0 text-base tabular-nums", row?.value == null && "text-text-secondary")}>{row ? num(row.value) : "Sin dato"}</dd>
                    </div>
                  );
                })}
              </dl>
              {/* Un valor sin dato dice por qué (fórmula sin resultado guardado, texto, fecha ambigua): nunca queda mudo. */}
              {issueMessages(m).map((msg) => (
                <p key={msg} className="break-words text-xs text-text-secondary">
                  {msg}
                </p>
              ))}
            </div>
            <div className="min-w-0">
              <MetricSelect
                id={`m-${f.finding_id}-${choiceKey(m)}`}
                label={`Métrica para ${m.label}${m.scenario && SCENARIO_LABEL[m.scenario] ? ` (${SCENARIO_LABEL[m.scenario]})` : ""}`}
                value={choices[choiceKey(m)] ?? null}
                onChange={(id) => setChoice(choiceKey(m), id)}
                metrics={allMetrics}
                emptyLabel="Sin asignar, no se carga"
                onCreateNew={(done) => ctx.requestNewMetric(m.label, done)}
              />
              {m.suggested_metric_id && m.match_basis === "ai" && (
                <p className="mt-1 text-xs text-text-secondary">
                  {assignable.has(m.suggested_metric_id)
                    ? `Parece ser ${ctx.nameOf(m.suggested_metric_id)}, según tus métricas. Revísalo y confirma la fila.`
                    : `Parece ser ${ctx.nameOf(m.suggested_metric_id)}, según tus métricas, pero esa métrica se calcula sola y no recibe valores directos.`}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-text-secondary">
        Los valores solo se cargan en métricas de carga manual. Las que se calculan solas, como ARR, no reciben un valor directo. Lo que quede sin asignar no se guarda.
      </p>
      {assigned === 0 && <p className="text-base text-text">Ninguna fila tiene métrica asignada, así que esto no se va a guardar.</p>}
      {wantsScale && (
        <ScaleChoice
          name={`scale-${f.finding_id}`}
          value={scale}
          mixed={mixedScale}
          onChange={(v) => {
            setScale(v);
            if (!confirmFirst) commit(choices, v);
            else if (answered) ctx.onAnswer(f.finding_id, null);
          }}
        />
      )}
      {wantsYear && (
        <YearChoice
          name={`year-${f.finding_id}`}
          value={yearRaw}
          onChange={(v) => {
            setYearRaw(v);
            const y = parseYear(v);
            if (!confirmFirst) commit(choices, scale, y);
            else if (answered) ctx.onAnswer(f.finding_id, null);
          }}
        />
      )}
      {needsDecision && !confirmFirst && wantsScale && !answered && (
        <p className="text-xs text-text">Elige la escala del porcentaje para poder seguir.</p>
      )}
      {blockedByDuplicates && !confirmFirst && (
        <p className="text-xs text-text">Para seguir, trátalo como listado o deja las filas sin asignar.</p>
      )}
      <AnswerBar
        f={f}
        required={confirmFirst}
        answered={answered}
        canConfirm={(!wantsScale || !!scale) && !yearMissing && !blockedByDuplicates}
        blockedReason={
          blockedByDuplicates
            ? "Trátalo como listado o deja la fila sin asignar para confirmar."
            : yearMissing
              ? "Indica el año de los meses para confirmar."
              : "Elige cómo viene el porcentaje para confirmar."
        }
        onConfirm={() => commit(choices, scale)}
        onSkip={() => ctx.onAnswer(f.finding_id, skipDecision(f))}
        onChange={() => ctx.onAnswer(f.finding_id, null)}
      />
    </CardShell>
  );
}

function ScalarCard({ f, ctx }: { f: ScalarFinding; ctx: ReviewContext }) {
  const answered = f.finding_id in ctx.decisions;
  const [metricId, setMetricId] = useState<string | null>(
    f.suggested_metric_id && ctx.inputMetrics.some((m) => m.id === f.suggested_metric_id) ? f.suggested_metric_id : null
  );
  const [period, setPeriod] = useState<string>(f.period.proposed ?? "");
  const [scale, setScale] = useState<PercentScale | undefined>(undefined);
  const wantsScale = needsPercentScale([metricId], ctx.unitOf);
  // Un valor listo pasa a exigir respuesta si lo que se carga es un porcentaje: la escala nunca se adivina.
  const required = f.needs_confirmation || wantsScale;
  const ready = !!metricId && isValidPeriod(period) && (!wantsScale || !!scale);
  const reason = !metricId ? "Elige en qué métrica se carga." : !isValidPeriod(period) ? "Elige a qué mes corresponde." : "Elige cómo viene el porcentaje.";
  const { setExtraNeeding } = ctx;
  useEffect(() => {
    setExtraNeeding(f.finding_id, !f.needs_confirmation && wantsScale);
  }, [setExtraNeeding, f.finding_id, f.needs_confirmation, wantsScale]);

  // Un valor listo se actualiza solo al editarlo; uno a confirmar espera el botón.
  const edit = (nextMetric: string | null, nextPeriod: string) => {
    if (f.needs_confirmation) return;
    if (nextMetric && isValidPeriod(nextPeriod) && !needsPercentScale([nextMetric], ctx.unitOf)) {
      ctx.onAnswer(f.finding_id, scalarDecision(f, nextMetric, nextPeriod));
    } else ctx.onAnswer(f.finding_id, null);
  };
  const locked = answered && required;

  return (
    <CardShell f={f} answered={answered} ctx={ctx} required={required}>
      <div>
        <p className="break-words text-base font-medium">
          {f.label}: {num(f.value)}
        </p>
        <p className="text-xs text-text-secondary">Celda {f.cell}</p>
      </div>
      <ConcernList f={f} hide={/\bmes\b|per[ií]odo/i} />
      <p className="text-base text-text-secondary">
        {f.period.proposed ? `Proponemos ${periodLabel(f.period.proposed)}: ${f.period.reason}` : "Esta celda no dice a qué mes corresponde y no lo asumimos. Elígelo tú."}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor={`p-${f.finding_id}`} className="text-base font-medium">Mes</label>
          <input
            id={`p-${f.finding_id}`}
            type="month"
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value);
              edit(metricId, e.target.value);
            }}
            className={SELECT_CLASS}
            disabled={locked}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`mm-${f.finding_id}`} className="text-base font-medium">Se carga en</label>
          <MetricSelect
            id={`mm-${f.finding_id}`}
            label={`Se carga en, ${f.label}`}
            value={metricId}
            onChange={(id) => {
              setMetricId(id);
              edit(id, period);
            }}
            metrics={ctx.allMetrics ?? ctx.inputMetrics}
            emptyLabel="Elegir métrica"
            disabled={locked}
            onCreateNew={(done) => ctx.requestNewMetric(f.label, done)}
          />
        </div>
      </div>
      {wantsScale && <ScaleChoice name={`scale-${f.finding_id}`} value={scale} onChange={setScale} disabled={locked} />}
      <AnswerBar
        f={f}
        required={required}
        answered={answered}
        canConfirm={ready}
        blockedReason={reason}
        onConfirm={() => ctx.onAnswer(f.finding_id, scalarDecision(f, metricId!, period, wantsScale ? scale : undefined))}
        onSkip={() => ctx.onAnswer(f.finding_id, skipDecision(f))}
        onChange={() => ctx.onAnswer(f.finding_id, null)}
      />
    </CardShell>
  );
}

export const EXCLUDED_REASON: Record<string, string> = {
  missing_date: "sin fecha",
  ambiguous_date: "con fecha ambigua",
  missing_amount: "sin monto",
  invalid_amount: "con un monto que no es un número",
  missing_event: "sin tipo de evento",
  total_row: "de totales",
};

export const PARTIAL_REASON: Record<string, string> = {
  current_month: "Mes en curso, todavía incompleto",
  few_rows: "Tiene muchas menos filas que los demás meses",
};

// Si el backend no trae la serie completa, se usa la vista previa.
function monthlyOf(p: DatasetProposal): MonthlyValue[] {
  return p.monthly ?? (p.preview ?? []).map((x) => ({ period: x.period, value: x.value, rows: 0 }));
}

const VISIBLE_MONTHS = 6;

function ProposalBlock({
  p,
  choice,
  unit,
  ctx,
  disabled,
  onMetric,
  onAbsolute,
}: {
  p: DatasetProposal;
  choice: DatasetChoice;
  unit: string | null;
  ctx: ReviewContext;
  disabled: boolean;
  onMetric: (id: string | null) => void;
  onAbsolute: (absolute: boolean) => void;
}) {
  const [all, setAll] = useState(false);
  const months = monthlyOf(p);
  const shown = all ? months : months.slice(-VISIBLE_MONTHS);
  const selectId = `ds-${p.key}`;
  const rec = p.recommended;
  const showReason = !!rec && choice.metricId === rec.metric_id;
  const missing = p.kpi_missing;
  const notAssignable = p.kpi_not_assignable;
  const last = months[months.length - 1];
  const partialCount = months.filter((m) => m.partial).length;
  const allMetrics = ctx.allMetrics ?? ctx.inputMetrics;
  // Solo se muestra lo que recomienda el backend. El parecido entre nombres lo decide la IA, no esta pantalla.
  const suggestions = useMemo(() => (rec ? [{ metricId: rec.metric_id, reason: rec.reason, score: 1 }] : []), [rec]);
  return (
    <div className="space-y-3 rounded-btn border border-border p-3">
      <div className="grid gap-3 sm:grid-cols-main-aside-fluid sm:items-start">
        <div className="min-w-0">
          <p className="break-words text-base font-medium">{p.label}</p>
          {showReason && <p className="mt-1 text-xs text-text-secondary">{rec!.reason}</p>}
          {last && (
            <p className="mt-1 text-xs text-text-secondary">
              {months.length} {months.length === 1 ? "mes" : "meses"}. Último, {periodLabel(last.period)}: {num(last.value)}
              {unit ? ` ${unit}` : ""}
              {partialCount > 0 && <span className="ml-2 font-medium text-text">{partialCount === 1 ? "1 parcial" : `${partialCount} parciales`}</span>}
            </p>
          )}
        </div>
        <div className="space-y-1">
          <label htmlFor={selectId} className="text-xs font-medium text-text-secondary">Se carga en</label>
          <MetricSelect
            id={selectId}
            label={`Métrica para ${p.label}`}
            value={choice.metricId}
            onChange={onMetric}
            metrics={allMetrics}
            suggestions={suggestions}
            emptyLabel="No cargar"
            disabled={disabled}
            onCreateNew={(done) => ctx.requestNewMetric(missing?.suggested_name ?? p.label, done)}
          />
        </div>
      </div>
      {months.length === 0 ? (
        <p className="text-base text-text-secondary">Este cálculo no tiene valores por mes, así que no hay meses para revisar.</p>
      ) : (
        <details>
          <summary className="min-h-btn-md hit-target cursor-pointer py-2 text-base text-text-secondary">Ver los valores por mes</summary>
          <div className="overflow-x-auto">
            <table className="w-full text-base">
              <thead>
                <tr className="text-left text-xs text-text-secondary">
                  <th scope="col" className="py-2 pr-3 font-medium">Mes</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Valor{unit ? ` (${unit})` : ""}</th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">Filas</th>
                  <th scope="col" className="py-2 pl-2 font-medium"><span className="sr-only">Estado</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((m) => (
                  <tr key={m.period} className="border-t border-border">
                    <th scope="row" className="py-2 pr-3 text-left font-normal">{periodLabel(m.period)}</th>
                    <td className="px-2 py-2 text-right tabular-nums">{num(m.value)}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-text-secondary">{m.rows > 0 ? m.rows.toLocaleString("es-AR") : ""}</td>
                    <td className="py-2 pl-2">
                      {m.partial && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-warning-subtle px-2 py-1 text-xs font-medium text-text" title={m.partial_reason ? PARTIAL_REASON[normalizePartialReason(m.partial_reason)] : undefined}>
                          <AlertTriangle size={12} aria-hidden="true" />
                          Parcial
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {months.length > VISIBLE_MONTHS && (
              <Button type="button" variant="ghost" size="sm" className="mt-1" onClick={() => setAll(!all)}>
                {all ? "Ver menos meses" : `Ver los ${months.length} meses`}
              </Button>
            )}
          </div>
        </details>
      )}
      {missing && !choice.metricId && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-btn border border-border bg-pill-bg p-3">
          <p className="min-w-0 flex-1 text-base">Todavía no tienes la métrica «{missing.suggested_name}». Créala y cargamos estos meses ahí.</p>
          <Button
            type="button"
            variant="secondary"
            disabled={disabled}
            className="h-auto whitespace-normal py-2 text-left"
            onClick={() =>
              ctx.requestNewMetric(missing.suggested_name, onMetric, {
                metricId: missing.metric_id,
                category: missing.suggested_category,
                unit: missing.suggested_unit,
                valueType: presetValueType(missing.suggested_value_type),
              })
            }
          >
            Crear {missing.suggested_name}
          </Button>
        </div>
      )}
      {notAssignable && !choice.metricId && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-btn border border-border bg-pill-bg p-3">
          <p className="min-w-0 flex-1 text-base">
            {notAssignable.message ??
              `«${notAssignable.metric_name ?? notAssignable.metric_id}» se calcula sola y no recibe valores directos.`}{" "}
            Puedes crear una métrica de carga y guardar estos meses ahí.
          </p>
          <Button
            type="button"
            variant="secondary"
            disabled={disabled}
            className="h-auto whitespace-normal py-2 text-left"
            onClick={() =>
              ctx.requestNewMetric(`${notAssignable.suggested_name} (carga)`, onMetric, {
                metricId: notAssignable.suggested_metric_id,
                category: notAssignable.suggested_category,
                unit: notAssignable.suggested_unit,
                valueType: presetValueType(notAssignable.suggested_value_type),
              })
            }
          >
            Crear {notAssignable.suggested_name} (carga)
          </Button>
        </div>
      )}
      {p.has_negative_values && choice.metricId && (
        <fieldset className="space-y-1">
          <legend className="text-base font-medium">Hay montos en negativo. ¿Cómo se guardan?</legend>
          {(
            [
              [true, "En positivo (magnitud, ej. 450)"],
              [false, "Con su signo (ej. -450)"],
            ] as const
          ).map(([v, label]) => (
            <label key={String(v)} className="flex min-h-btn-lg items-center gap-2 text-base">
              <input type="radio" name={`abs-${p.key}`} checked={choice.absolute === v} onChange={() => onAbsolute(v)} disabled={disabled} className="h-4 w-4" />
              {label}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}

function DatasetCard({ f, ctx }: { f: DatasetFinding; ctx: ReviewContext }) {
  const answered = f.finding_id in ctx.decisions;
  const assignable = useMemo(() => new Set(ctx.inputMetrics.map((m) => m.id)), [ctx.inputMetrics]);
  const proposals = useMemo(() => datasetProposals(f), [f]);
  const [plan, setPlan] = useState<DatasetPlan>(() => initialDatasetPlan(f, assignable));
  const partials = useMemo(() => partialPeriods(f), [f]);
  const conflicts = datasetConflicts(plan);
  const sums = datasetSums(plan);
  const assigned = assignedProposals(plan).length;
  const byKey = new Map(proposals.map((p) => [p.key, p]));
  // Si el listado trae montos negativos hacia una métrica, el signo se confirma aunque el hallazgo venga "listo".
  const needsSign = useMemo(() => datasetNeedsSign(f, initialDatasetPlan(f, assignable)), [f, assignable]);
  const confirmFirst = f.needs_confirmation || needsSign;
  const { setExtraNeeding } = ctx;
  useEffect(() => {
    setExtraNeeding(f.finding_id, !f.needs_confirmation && (conflicts.length > 0 || needsSign));
  }, [setExtraNeeding, f.finding_id, f.needs_confirmation, conflicts.length, needsSign]);

  // Lo que se resuelve desde el resumen (conservar o reemplazar meses incompletos) vuelve a la tarjeta,
  // así editar después no pierde esa decisión ni deja el checkbox mostrando otra cosa.
  const decided = ctx.decisions[f.finding_id];
  useEffect(() => {
    const o = decided?.overrides;
    if (!o || !("monthly_metrics" in o)) return;
    const ex = [...(o.exclude_periods ?? [])].sort();
    const ow = !!o.overwrite_partial;
    setPlan((p) => {
      const same = p.overwritePartial === ow && p.excluded.length === ex.length && [...p.excluded].sort().every((x, i) => x === ex[i]);
      return same ? p : { ...p, excluded: ex, overwritePartial: ow };
    });
  }, [decided]);

  // Un listado listo se actualiza solo; uno a confirmar espera el botón.
  const commit = (raw: DatasetPlan) => {
    // Una suma solo vale mientras haya dos o más cálculos en la misma métrica: no se reaplica sola después.
    const next = { ...raw, combine: datasetSums(raw).map((s) => s.metricId) };
    setPlan(next);
    if (confirmFirst) {
      if (answered) ctx.onAnswer(f.finding_id, null);
      return;
    }
    if (datasetConflicts(next).length > 0) return ctx.onAnswer(f.finding_id, null);
    if (assignedProposals(next).length === 0 && !next.storeRows) return ctx.onAnswer(f.finding_id, skipDecision(f));
    ctx.onAnswer(f.finding_id, datasetDecision(f, next));
  };
  const setMetric = (key: string, id: string | null) => {
    const p = byKey.get(key)!;
    commit({ ...plan, choices: { ...plan.choices, [key]: { metricId: id, absolute: absoluteFor(p, id) } } });
  };
  const setAbsolute = (key: string, absolute: boolean) =>
    commit({ ...plan, choices: { ...plan.choices, [key]: { ...plan.choices[key], absolute } } });
  const keepOnly = (metricId: string, keepKey: string) => {
    const choices = { ...plan.choices };
    for (const [k, c] of Object.entries(choices)) if (c.metricId === metricId && k !== keepKey) choices[k] = { ...c, metricId: null };
    commit({ ...plan, choices });
  };
  const sumInto = (metricId: string) => commit({ ...plan, combine: [...plan.combine, metricId] });
  const stopSumming = (metricId: string) => commit({ ...plan, combine: plan.combine.filter((id) => id !== metricId) });
  const excludePartial = partials.length > 0 && partials.every((p) => plan.excluded.includes(p));

  // Lo que tiene un destino (o puede tenerlo creando la métrica) va a la vista; el resto queda plegado.
  // El backend ordena y marca la prioridad. Sin ese dato (análisis viejos) se decide por si tiene destino posible.
  const primary = proposals.filter((p) =>
    p.priority
      ? p.priority === "primary" || !!plan.choices[p.key]?.metricId
      : p.is_proposed === true || !!p.recommended || !!p.kpi_missing || !!p.kpi_not_assignable || !!plan.choices[p.key]?.metricId
  );
  const others = proposals.filter((p) => !primary.includes(p));
  const unitFor = (key: string) => f.currency_detected ?? ctx.unitOf(plan.choices[key]?.metricId ?? "") ?? byKey.get(key)?.recommended?.unit ?? null;
  const excluded = f.excluded_rows ?? [];

  const block = (p: DatasetProposal) => (
    <ProposalBlock
      key={p.key}
      p={p}
      choice={plan.choices[p.key]}
      unit={unitFor(p.key)}
      ctx={ctx}
      disabled={answered && confirmFirst}
      onMetric={(id) => setMetric(p.key, id)}
      onAbsolute={(v) => setAbsolute(p.key, v)}
    />
  );

  return (
    <CardShell f={f} answered={answered} ctx={ctx} required={confirmFirst}>
      <div>
        <p className="text-base font-medium">Listado de {f.row_count.toLocaleString("es-AR")} filas</p>
        <p className="break-words text-xs text-text-secondary">
          Fecha: {f.date_column ?? "no encontramos"}. Montos: {f.amount_columns.join(", ") || "ninguno"}. Para filtrar: {f.filter_columns.join(", ") || "ninguno"}.
        </p>
        {typeof f.rows_used === "number" && (
          <p className="mt-1 text-xs text-text-secondary">
            Usamos {f.rows_used.toLocaleString("es-AR")} de {f.row_count.toLocaleString("es-AR")} filas.
          </p>
        )}
      </div>
      <ConcernList f={f} />
      <ExcludedRowsNote rows={excluded} />
      <p className="text-base text-text-secondary">
        Calculamos cada mes con los valores de tus celdas. Elige en qué métrica se guarda cada cálculo.
      </p>
      {proposals.length === 0 ? (
        <p className="text-base text-text-secondary">No encontramos cálculos por mes para proponer. Puedes guardar las filas y armar tus propias métricas después.</p>
      ) : (
        <div className="space-y-3">
          {primary.map(block)}
          {others.length > 0 && (
            <details className="rounded-btn border border-border p-3" open={primary.length === 0 || undefined}>
              <summary className="min-h-btn-md hit-target cursor-pointer text-base font-medium">{primary.length === 0 ? "Cálculos posibles" : "Otros cálculos posibles"} ({others.length})</summary>
              <div className="mt-3 space-y-3">{others.map(block)}</div>
            </details>
          )}
        </div>
      )}
      {conflicts.map((c) => (
        <div key={c.metricId} role="alert" className="space-y-2 rounded-btn border border-warning-border bg-warning-subtle p-3">
          <p className="text-base font-medium">
            {c.keys.length} cálculos van a «{ctx.nameOf(c.metricId)}». Cada mes puede tener un solo valor: sumalos o elige cuál usar.
          </p>
          <div className="flex flex-wrap gap-2">
            {ctx.unitOf(c.metricId) !== "%" && (
              <Button variant="secondary" type="button" onClick={() => sumInto(c.metricId)}>
                Sumar los {c.keys.length} cálculos
              </Button>
            )}
            {c.keys.map((k) => (
              <Button key={k} type="button" variant="secondary" className="h-auto whitespace-normal py-2 text-left" onClick={() => keepOnly(c.metricId, k)}>
                Usar solo «{byKey.get(k)?.label}»
              </Button>
            ))}
          </div>
        </div>
      ))}
      {sums.map((s) => (
        <div key={s.metricId} className="flex flex-wrap items-center justify-between gap-2 rounded-btn border border-border bg-pill-bg p-3">
          <p className="min-w-0 flex-1 text-base">
            En «{ctx.nameOf(s.metricId)}» se guarda la suma mes a mes de: {s.keys.map((k) => byKey.get(k)?.label).join(" + ")}.
          </p>
          <Button type="button" variant="secondary" onClick={() => stopSumming(s.metricId)}>
            Dejar de sumar
          </Button>
        </div>
      ))}
      {partials.length > 0 && (
        <label className="flex min-h-btn-lg items-start gap-3 rounded-btn border border-border p-3 text-base">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4"
            checked={excludePartial}
            onChange={(e) => commit({ ...plan, excluded: e.target.checked ? [...partials] : [] })}
          />
          <span className="min-w-0 flex-1">
            <span className="font-medium">No cargar los meses incompletos ({partials.map(periodLabel).join(", ")})</span>
            <span className="block text-xs text-text-secondary">{f.partial_rule ?? "Son meses con menos datos que el resto."} Si ya tenías un valor completo, no se pisa.</span>
          </span>
        </label>
      )}
      <label className="flex min-h-btn-lg items-start gap-3 rounded-btn border border-border p-3 text-base">
        <input type="checkbox" className="mt-1 h-4 w-4" checked={plan.storeRows} onChange={(e) => commit({ ...plan, storeRows: e.target.checked })} />
        <span className="min-w-0 flex-1">
          <span className="font-medium">Guardar también las filas originales</span>
          <span className="block text-xs text-text-secondary">Sirve para armar tus propias métricas después. Por defecto se guardan solo los valores por mes.</span>
        </span>
      </label>
      {assigned === 0 && !plan.storeRows && <p className="text-base text-text">Ningún cálculo tiene métrica asignada, así que esto no se va a guardar.</p>}
      <AnswerBar
        f={f}
        required={confirmFirst}
        answered={answered}
        canConfirm={(assigned > 0 || plan.storeRows) && conflicts.length === 0}
        blockedReason={conflicts.length > 0 ? "Elige cuál usar cuando dos cálculos van a la misma métrica." : "Asigna una métrica a algún cálculo o guarda las filas. Si no, usa No cargar esto."}
        onConfirm={() => ctx.onAnswer(f.finding_id, datasetDecision(f, plan))}
        onSkip={() => ctx.onAnswer(f.finding_id, skipDecision(f))}
        onChange={() => ctx.onAnswer(f.finding_id, null)}
      />
    </CardShell>
  );
}

function FindingCard({ f, ctx }: { f: Finding; ctx: ReviewContext }) {
  if (f.kind === "series") return <SeriesCard f={f} ctx={ctx} />;
  if (f.kind === "scalar") return <ScalarCard f={f} ctx={ctx} />;
  return <DatasetCard f={f} ctx={ctx} />;
}

const REGION_KINDS: { value: ManualRegion["kind"]; label: string }[] = [
  { value: "table", label: "Tabla con encabezados (una fila por registro)" },
  { value: "grid", label: "Cuadrícula (meses en columnas o en filas)" },
  { value: "scalar", label: "Un valor suelto con su etiqueta" },
];

// Salida segura: si la lectura automática no encuentra tus datos, marcás dónde están.
function ManualRegionForm({ sheets, ctx }: { sheets: string[]; ctx: ReviewContext }) {
  const [sheet, setSheet] = useState(sheets[0] ?? "");
  const [range, setRange] = useState("");
  const [kind, setKind] = useState<ManualRegion["kind"]>("table");
  const valid = isValidRange(range) && sheet !== "";
  return (
    <form
      className="space-y-3 rounded-card border border-border bg-surface-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) ctx.onManualRegion({ sheet, range: range.trim().toUpperCase(), kind });
      }}
    >
      <p className="text-base font-medium">Marca dónde están tus datos</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <label htmlFor="mr-sheet" className="text-base">Hoja</label>
          <select id="mr-sheet" className={SELECT_CLASS} value={sheet} onChange={(e) => setSheet(e.target.value)}>
            {sheets.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="mr-range" className="text-base">Rango</label>
          <input id="mr-range" className={SELECT_CLASS} value={range} onChange={(e) => setRange(e.target.value)} placeholder="A1:D20" aria-describedby="mr-range-help" aria-invalid={!!range && !isValidRange(range)} autoComplete="off" />
          <p id="mr-range-help" className={cn("text-xs", range && !isValidRange(range) ? "text-danger" : "text-text-secondary")}>
            {range && !isValidRange(range) ? "Escríbelo como A1:D20, de la primera a la última celda." : "Desde la primera hasta la última celda, por ejemplo A1:D20."}
          </p>
        </div>
        <div className="space-y-1">
          <label htmlFor="mr-kind" className="text-base">Qué es</label>
          <select id="mr-kind" className={SELECT_CLASS} value={kind} onChange={(e) => setKind(e.target.value as ManualRegion["kind"])}>
            {REGION_KINDS.map((k) => (
              <option key={k.value} value={k.value}>{k.label}</option>
            ))}
          </select>
        </div>
      </div>
      <Button variant="secondary" type="submit" disabled={!valid || ctx.busy}>Releer esa zona</Button>
    </form>
  );
}

type Props = {
  analysis: AnalyzeWorkbookResponse;
  ctx: ReviewContext;
  busy: boolean;
  onRetryAi: () => void;
  onBack: () => void;
  needsDecisionIds: Set<string>;
};

export function ReviewStep({ analysis, ctx, busy, onRetryAi, onBack, needsDecisionIds }: Props) {
  const pendingIds = [...needsDecisionIds].filter((id) => !(id in ctx.decisions));
  const [onlyPending, setOnlyPending] = useState(analysis.findings.length > 8);
  // Con la vista "Pendientes", lo que se acaba de responder no desaparece de golpe:
  // sigue a la vista (con "Cambiar respuesta") hasta que se cambie de vista.
  const shown = useRef<Set<string>>(new Set());
  if (onlyPending) {
    for (const f of analysis.findings) if (needsDecisionIds.has(f.finding_id) && !(f.finding_id in ctx.decisions)) shown.current.add(f.finding_id);
  }
  const visible = onlyPending ? analysis.findings.filter((f) => shown.current.has(f.finding_id)) : analysis.findings;
  const bySheet = useMemo(() => {
    const map = new Map<string, Finding[]>();
    for (const f of visible) map.set(f.region_ref.sheet, [...(map.get(f.region_ref.sheet) ?? []), f]);
    return [...map.entries()];
  }, [visible]);
  const ready = analysis.findings.length - needsDecisionIds.size;
  const aiError = analysis.status === "partial" ? analysis.ai?.error : undefined;
  // D99: sin consultas de IA del mes la lectura asistida no está disponible; no es reintentable y los datos ya están leídos.
  const aiCreditsOut = isWorkbookCreditCode(analysis.ai?.error?.code) || isWorkbookCreditCode(analysis.ai?.reason);
  const nothing = analysis.findings.length === 0;

  return (
    <div className="space-y-5">
      <div className="rounded-card border border-border bg-surface-card p-4" aria-live="polite">
        <p className="text-md font-medium">
          {nothing
            ? "No encontramos datos para cargar en las hojas elegidas."
            : `Encontramos ${analysis.findings.length} ${analysis.findings.length === 1 ? "hallazgo" : "hallazgos"}. ${ready} ${ready === 1 ? "está listo" : "están listos"} y ${needsDecisionIds.size} ${needsDecisionIds.size === 1 ? "necesita" : "necesitan"} tu confirmación.`}
        </p>
        {!nothing && (
          <p className="mt-1 text-base text-text-secondary">
            {needsDecisionIds.size === 0
              ? "No hay nada que confirmar. Revisa lo que encontramos y sigue."
              : `Confirmaste ${needsDecisionIds.size - pendingIds.length} de ${needsDecisionIds.size}. Lo demás ya está resuelto, revísalo si quieres.`}
          </p>
        )}
      </div>

      {aiCreditsOut && (
        <div role="status" className="rounded-card border border-warning-border bg-warning-subtle p-4">
          <p className="text-base">
            <span className="font-medium">La lectura asistida no está disponible por ahora.</span> Los datos ya están leídos y se puede seguir: los nombres de las filas se asignan a mano. Las consultas de IA se renuevan el día 1.
          </p>
        </div>
      )}

      {aiError && !aiCreditsOut && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-warning-border bg-warning-subtle p-4">
          <p className="text-base">
            <span className="font-medium">No pudimos terminar las sugerencias de nombres.</span> Tus datos ya están leídos y puedes seguir. Si quieres, prueba de nuevo para sumar las que faltan.
          </p>
          {aiError.retryable && (
            <Button type="button" variant="secondary" onClick={onRetryAi} disabled={busy}>
              Probar de nuevo
            </Button>
          )}
        </div>
      )}

      {analysis.warnings.length > 0 && (
        <ul className="space-y-1 rounded-card border border-border bg-surface-card p-4 text-base text-text-secondary">
          {analysis.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      {analysis.findings.length > 8 && (
        <div className="flex gap-2" role="group" aria-label="Qué hallazgos mostrar">
          <Button type="button" variant={onlyPending ? "secondary" : "ghost"} size="sm" aria-pressed={onlyPending} onClick={() => {
              shown.current = new Set();
              setOnlyPending(true);
            }}>
            Pendientes ({pendingIds.length})
          </Button>
          <Button type="button" variant={!onlyPending ? "secondary" : "ghost"} size="sm" aria-pressed={!onlyPending} onClick={() => setOnlyPending(false)}>
            Todos ({analysis.findings.length})
          </Button>
        </div>
      )}

      {bySheet.map(([sheet, fs], i) => (
        <section key={sheet} aria-labelledby={`review-sheet-${i}`} className="space-y-3">
          <h3 id={`review-sheet-${i}`} className="break-words text-md font-medium">{sheet}</h3>
          {fs.map((f) => (
            <FindingCard key={f.finding_id} f={f} ctx={ctx} />
          ))}
        </section>
      ))}

      {onlyPending && pendingIds.length === 0 && !nothing && (
        <p className="rounded-card border border-border bg-surface-card p-4 text-base text-text-secondary">
          No queda nada pendiente. Mira "Todos" si quieres revisar lo que ya estaba resuelto.
        </p>
      )}

      {(nothing || analysis.unresolved.length > 0) && (
        <ManualRegionForm sheets={analysis.sheets.filter((sh) => sh.included).map((sh) => sh.name)} ctx={ctx} />
      )}

      {analysis.unresolved.length > 0 && (
        <section className="rounded-card border border-border bg-surface-card p-4">
          <h3 className="text-md font-medium">Sin interpretar</h3>
          <p className="mt-1 text-base text-text-secondary">
            {analysis.unresolved.length} {analysis.unresolved.length === 1 ? "zona no se pudo" : "zonas no se pudieron"} interpretar. No se perdió nada: queda guardado como dato crudo y lo puedes usar después en el constructor de métricas.
          </p>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface-card p-4">
        <p id="review-status" className={cn("text-base", pendingIds.length > 0 ? "font-medium text-text" : "text-text-secondary")} aria-live="polite">
          {nothing
            ? "Todavía no hay nada para guardar. Marca el rango con tus datos o vuelve a elegir hojas o archivo."
            : pendingIds.length > 0
              ? `Faltan ${pendingIds.length} ${pendingIds.length === 1 ? "confirmación" : "confirmaciones"} para ver qué se guarda.`
              : "Todo confirmado. Abajo ves qué se va a guardar."}
        </p>
        <Button type="button" variant="secondary" onClick={onBack}>Volver</Button>
      </div>
    </div>
  );
}
