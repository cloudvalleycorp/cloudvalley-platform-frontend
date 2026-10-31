import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Info, ChevronLeft, ChevronRight, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PrivacyToggle } from "@/components/privacy/PrivacyToggle";
import type { MetricDef, InputsMap } from "@/lib/metrics";
import { sourceLabel, sourceSettingsPath } from "@/lib/metrics";
import { formatAmount, formatMetricUnit, formatNumber } from "@/lib/formatAmount";
import { missingInputsFor } from "@/lib/metricInputs";
import { ScrollHint } from "@/components/metrics/ScrollHint";
import type { NumberFormat } from "@/lib/companySettings";
import { evalFormula } from "@/lib/formulaEngine";
import { toPeriodString } from "@/lib/metricPeriod";
import { useEvaluatedMetrics } from "@/hooks/useEvaluatedMetrics";

const months = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

type Props = {
  year: number;
  onYearChange: (y: number) => void;
  inputDefs: MetricDef[]; // input defs in current category
  calcDefs: MetricDef[]; // calculated defs in current category
  allInputDefs: MetricDef[]; // all input defs across categories (for formulas)
  allCalcDefs?: MetricDef[]; // all calculated defs across categories (metric reuse inside formulas)
  // entries[metric_id]["YYYY-M"] = value
  entries: Record<string, Record<string, number>>;
  // Devuelve los cambios que NO se pudieron guardar (metricId+month) — save()
  // los deja en `pending` en vez de descartarlos junto con los que sí se
  // guardaron. Antes onSaveBatch no devolvía nada y save() vaciaba `pending`
  // sin condición: un rechazo del backend (ej. "formulario manual no
  // habilitado para esta startup") hacía que el valor tipeado desapareciera
  // de la celda sin haberse guardado y sin ningún indicio ahí mismo de que
  // falló — encontrado en vivo 2026-09-03.
  onSaveBatch: (
    changes: { metricId: string; year: number; month: number; value: number | null }[]
  ) => Promise<{ metricId: string; month: number }[]>;
  privacy: Record<string, boolean>; // metric_id -> is_public
  onTogglePrivacy?: (metricId: string, next: boolean) => Promise<void>;
  onInfo: (m: MetricDef) => void;
  // Valores pre-resueltos de FIELDSUM/FIELDCOUNT/FIELDCOUNTD/FIELDAVG por
  // período ("YYYY-MM", ver toPeriodString) — necesarios para que una
  // fórmula que lee datos crudos de una integración calcule algo en cada
  // columna del año. Sin esto, esas fórmulas dan "—" en todo el grid (no
  // rompen, simplemente no tienen con qué calcular).
  rawFieldValuesByPeriod?: Record<string, Record<string, number | null>>;
  // Necesario para pedir los valores de las métricas query-based vía
  // evaluate-metrics (ver useEvaluatedMetrics) — las 12 columnas del año en
  // un solo request (el máximo permitido por el backend es 12 períodos).
  companyId: string | null;
  // Formato de numeración de la startup; sin configurar se lee como es-AR.
  numberFormat?: NumberFormat | null;
  // currencies[período][input_key]: moneda del valor (null = el valor se cargó sin moneda); sin la clave, no hay dato de moneda.
  currencies?: Record<string, Record<string, string | null>>;
  // valuesByCurrency[período][input_key][moneda] cuando el mes tiene valores en 2 o más monedas.
  valuesByCurrency?: Record<string, Record<string, Record<string, number>>>;
};

const k = (y: number, m: number) => `${y}-${m}`;

export function AnnualGrid({
  year,
  onYearChange,
  inputDefs,
  calcDefs,
  allInputDefs,
  allCalcDefs = [],
  entries,
  onSaveBatch,
  privacy,
  onTogglePrivacy,
  onInfo,
  rawFieldValuesByPeriod = {},
  companyId,
  numberFormat = null,
  currencies = {},
  valuesByCurrency = {},
}: Props) {
  // pending edits keyed `metric_id|month` -> raw string
  const [pending, setPending] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<{ metricId: string; month: number } | null>(null);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  // Reset pending when year changes
  useEffect(() => {
    setPending({});
    setEditing(null);
  }, [year]);

  const inputDefByKey = useMemo(() => {
    const map: Record<string, MetricDef> = {};
    for (const d of allInputDefs) if (d.input_key) map[d.input_key] = d;
    return map;
  }, [allInputDefs]);

  const inputDefById = useMemo(() => {
    const map: Record<string, MetricDef> = {};
    for (const d of allInputDefs) map[d.id] = d;
    return map;
  }, [allInputDefs]);

  // Rows whose source is an automated integration have no cells to tab into.
  const editableInputDefs = useMemo(() => inputDefs.filter((d) => !sourceLabel(d.source)), [inputDefs]);

  const inputsForMonth = (m: number): InputsMap => {
    const result: InputsMap = {};
    for (const def of allInputDefs) {
      if (!def.input_key) continue;
      const pendKey = `${def.id}|${m}`;
      const pendVal = pending[pendKey];
      if (pendVal !== undefined && pendVal !== "") {
        const n = Number(pendVal);
        if (!isNaN(n)) result[def.input_key] = n;
      } else if (pendVal === "") {
        // explicit clear, leave undefined
      } else {
        const v = entries[def.id]?.[k(year, m)];
        if (v !== undefined) result[def.input_key] = v;
      }
    }
    return result;
  };

  const startEdit = (metricId: string, month: number, current: number | undefined) => {
    setEditing({ metricId, month });
    const pendKey = `${metricId}|${month}`;
    setDraft(pending[pendKey] ?? current?.toString() ?? "");
  };

  const commit = (next?: { metricId: string; month: number }) => {
    if (!editing) return;
    const pendKey = `${editing.metricId}|${editing.month}`;
    setPending((p) => ({ ...p, [pendKey]: draft.trim() }));
    setEditing(next ?? null);
    if (next) {
      const pk = `${next.metricId}|${next.month}`;
      const current = entries[next.metricId]?.[k(year, next.month)];
      setDraft(pending[pk] ?? current?.toString() ?? "");
    }
  };

  const handleKey = (e: React.KeyboardEvent, metricId: string, month: number) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    } else if (e.key === "Escape") {
      setEditing(null);
    } else if (e.key === "Tab") {
      e.preventDefault();
      // move to next cell: next month, or first month of next (editable) input
      const idx = editableInputDefs.findIndex((d) => d.id === metricId);
      let nextMetric = metricId;
      let nextMonth = month + (e.shiftKey ? -1 : 1);
      if (nextMonth > 12) {
        nextMonth = 1;
        const ni = idx + 1;
        if (ni < editableInputDefs.length) nextMetric = editableInputDefs[ni].id;
        else {
          commit();
          return;
        }
      } else if (nextMonth < 1) {
        nextMonth = 12;
        const ni = idx - 1;
        if (ni >= 0) nextMetric = editableInputDefs[ni].id;
        else {
          commit();
          return;
        }
      }
      commit({ metricId: nextMetric, month: nextMonth });
    }
  };

  // La moneda se dice una vez por fila (junto al nombre); las celdas llevan solo el número con el formateador único.
  const formatInput = (metricId: string, n: number): string => {
    const d = inputDefById[metricId];
    if (d?.value_type === "money") return formatNumber(n, numberFormat);
    return formatAmount(n, { numberFormat, valueType: d?.value_type ?? null });
  };
  // Si el nombre ya termina en el código ("Revenue USD"), el sufijo no se repite.
  const withoutDup = (name: string, suffix: string | null): string | null =>
    suffix && name.trim().toLowerCase().endsWith(` ${suffix.toLowerCase()}`) ? null : suffix;
  const inputSuffix = (d: MetricDef): string | null => withoutDup(d.name, rowSuffix(d));
  const calcCell = (v: number, unit: string | null): string =>
    unit === "USD" ? formatNumber(v, numberFormat) : unit === "meses" ? formatMetricUnit(v, unit, numberFormat).replace(" meses", "") : formatMetricUnit(v, unit, numberFormat);
  const calcSuffix = (unit: string | null, name = ""): string | null => withoutDup(name, unit === "USD" || unit === "meses" ? unit : null);

  // Moneda de la fila: la declarada en la definición (currency, o una unidad que es un código de moneda).
  const rowCurrency = (d: MetricDef | undefined): string | null =>
    d?.currency ?? (d?.unit && /^[A-Z]{3}$/.test(d.unit) ? d.unit : null);

  const cellValue = (
    metricId: string,
    month: number
  ): { display: string; pending: boolean; multi: boolean; annotated: boolean } => {
    const pendKey = `${metricId}|${month}`;
    const pendVal = pending[pendKey];
    if (pendVal !== undefined) {
      const n = Number(pendVal);
      return { display: pendVal === "" || isNaN(n) ? "—" : formatInput(metricId, n), pending: true, multi: false, annotated: false };
    }
    const def = inputDefById[metricId];
    const key = def?.input_key ?? "";
    const period = toPeriodString(month, year);
    const v = entries[metricId]?.[k(year, month)];
    if (def?.value_type === "money") {
      // Varias monedas en el mes: todas con su código, nunca se elige una ni se suman.
      const multi = valuesByCurrency[period]?.[key];
      if (multi && Object.keys(multi).length > 1) {
        const text = Object.entries(multi)
          .map(([cur, n]) => `${cur} ${formatNumber(n, numberFormat)}`)
          .join(" / ");
        return { display: text, pending: false, multi: true, annotated: true };
      }
      if (v !== undefined && currencies[period] && key in currencies[period]) {
        const cur = currencies[period][key];
        const base = formatInput(metricId, v);
        if (cur === null) return { display: `${base} sin moneda`, pending: false, multi: false, annotated: rowCurrency(def) !== null };
        if (cur !== rowCurrency(def)) return { display: `${cur} ${base}`, pending: false, multi: false, annotated: true };
      }
    }
    return {
      display: v === undefined ? "—" : formatInput(metricId, v),
      pending: false,
      multi: false,
      annotated: false,
    };
  };
  // "Sin moneda" en la fila solo si ni la definición ni algún valor del año declaran una.
  const rowSuffix = (d: MetricDef): string | null => {
    if (d.value_type !== "money") return d.unit;
    const declared = rowCurrency(d);
    if (declared) return declared;
    const key = d.input_key ?? "";
    const anyValueCurrency = Object.entries(currencies).some(([p, byKey]) => p.startsWith(`${year}-`) && !!byKey[key]);
    return anyValueCurrency ? null : "Sin moneda";
  };

  // Métricas query-based (sin formula_expression) — el cálculo lo hace el
  // backend, se piden los 12 meses del año en un solo request de
  // evaluate-metrics (justo el máximo permitido).
  const queryCalcIds = useMemo(
    () => calcDefs.filter((d) => d.query && !d.formula_expression).map((d) => d.id),
    [calcDefs]
  );
  const { values: evaluatedValues, loading: evaluating, error: evaluationError, retry: retryEvaluation } = useEvaluatedMetrics(
    companyId,
    queryCalcIds,
    queryCalcIds.length > 0 ? { period_from: toPeriodString(1, year), period_to: toPeriodString(12, year) } : null
  );

  // Precomputed once per relevant-state change instead of re-running
  // calcDefs.length × 12 evalFormula calls on every render (e.g. every
  // keystroke while editing an unrelated input cell, since `draft` is local
  // state that re-renders the whole grid but doesn't touch `pending`/
  // `entries` until commit).
  const calcGrid = useMemo(() => {
    const table: Record<string, (number | null)[]> = {};
    // Un valor que llega aunque falte un dato que la métrica necesita ese mes es de un mes anterior.
    const carried: Record<string, boolean[]> = {};
    const allDefs = [...allInputDefs, ...allCalcDefs];
    for (const def of calcDefs) {
      const row: (number | null)[] = [];
      const carriedRow: boolean[] = [];
      for (let month = 1; month <= 12; month++) {
        if (!def.formula_expression) {
          // Query-based (cambio de contrato 2026-08-10) — leído de
          // evaluate-metrics en vez de evaluado acá. Sin dato para ese mes
          // (o metric_id todavía sin pedir) renderiza "—", igual que un mes
          // sin cargar.
          const qv = evaluatedValues[def.id]?.[toPeriodString(month, year)] ?? null;
          row.push(qv);
          carriedRow.push(qv !== null && missingInputsFor(def, allDefs, inputsForMonth(month), (off) => (month + off >= 1 && month + off <= 12 ? inputsForMonth(month + off) : null)).length > 0);
          continue;
        }
        const inputs = inputsForMonth(month);
        const rawFieldValues = rawFieldValuesByPeriod[toPeriodString(month, year)] ?? {};
        row.push(evalFormula(def.formula_expression, inputs, [], allCalcDefs, rawFieldValues));
        carriedRow.push(false);
      }
      table[def.id] = row;
      carried[def.id] = carriedRow;
    }
    return { table, carried };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calcDefs, allCalcDefs, allInputDefs, entries, pending, year, rawFieldValuesByPeriod, evaluatedValues]);

  const anyCarried = Object.values(calcGrid.carried).some((r) => r.some(Boolean));
  const pendingCount = Object.keys(pending).length;

  const save = async () => {
    const changes: { metricId: string; year: number; month: number; value: number | null }[] = [];
    for (const [pk, raw] of Object.entries(pending)) {
      const [metricId, monthStr] = pk.split("|");
      const month = Number(monthStr);
      if (raw.trim() === "") {
        changes.push({ metricId, year, month, value: null });
      } else {
        let n = Number(raw);
        if (!isNaN(n)) {
          if (inputDefById[metricId]?.value_type === "count") n = Math.round(n);
          changes.push({ metricId, year, month, value: n });
        }
      }
    }
    const failed = await onSaveBatch(changes);
    const failedKeys = new Set(failed.map((f) => `${f.metricId}|${f.month}`));
    setPending((prev) => {
      const next: Record<string, string> = {};
      for (const [pk, raw] of Object.entries(prev)) {
        if (failedKeys.has(pk)) next[pk] = raw;
      }
      return next;
    });
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => onYearChange(year - 1)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-md hover:bg-surface text-muted-foreground hover:text-foreground transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Año anterior"
          >
            <ChevronLeft size={14} strokeWidth={1.5} />
          </button>
          <span className="text-sm font-medium tabular-nums w-12 text-center">{year}</span>
          <button
            onClick={() => onYearChange(year + 1)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-md hover:bg-surface text-muted-foreground hover:text-foreground transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Año siguiente"
          >
            <ChevronRight size={14} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {evaluationError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 mb-3 text-sm text-destructive-dark">
          <span>No pudimos calcular las métricas.</span>
          <Button variant="outline" size="sm" className="min-h-11" onClick={retryEvaluation}>
            Reintentar
          </Button>
        </div>
      )}

      <ScrollHint
        label="Tabla anual de métricas"
        className="border border-border rounded-lg bg-card"
        scrollClassName="scroll-pl-[180px] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-scrollbar]:h-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border"
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground border-b border-border">
              <th className="text-left font-normal px-3 py-3 sticky left-0 bg-card z-10 min-w-[180px]">
                Métrica
              </th>
              {months.map((m, i) => (
                <th key={i} className="text-right font-normal px-1.5 py-3 tabular-nums min-w-[4.5rem]">
                  {m}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {inputDefs.length > 0 && (
              <>
                <tr>
                  <td colSpan={13} className="px-4 py-2 text-[0.6875rem] uppercase tracking-wide text-muted-foreground bg-surface/40">
                    Inputs
                  </td>
                </tr>
                {inputDefs.map((def) => {
                  const syncedFrom = sourceLabel(def.source);
                  const settingsPath = sourceSettingsPath(def.source, def.source_connection_id);
                  return (
                  <tr key={def.id} className="border-t border-border/40">
                    <td className="px-3 py-2 sticky left-0 z-[1] bg-card">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {onTogglePrivacy && (
                          <PrivacyToggle
                            isPublic={privacy[def.id] ?? true}
                            onChange={(next) => onTogglePrivacy(def.id, next)}
                          />
                        )}
                        <span className="text-sm">
                          {def.name}
                          {inputSuffix(def) && <span className="text-xs text-muted-foreground whitespace-nowrap">{"\u00a0"}{inputSuffix(def)}</span>}
                        </span>
                        {syncedFrom ? (
                          settingsPath ? (
                            <Link
                              to={settingsPath}
                              className="inline-flex items-center gap-1 text-xs text-muted-foreground border border-border rounded-full px-2 py-0.5 hover:text-foreground hover:border-foreground/30 transition-colors"
                              title={`Se sincroniza desde ${syncedFrom}. Click para ir a la conexión.`}
                            >
                              <Zap size={10} strokeWidth={2} aria-hidden="true" />
                              {syncedFrom}
                            </Link>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 text-xs text-muted-foreground border border-border rounded-full px-2 py-0.5"
                              title={`Se sincroniza desde ${syncedFrom}.`}
                            >
                              <Zap size={10} strokeWidth={2} aria-hidden="true" />
                              {syncedFrom}
                            </span>
                          )
                        ) : (
                          // Antes no había ningún acceso directo acá para
                          // conectar un input a una fuente ya conectada — el
                          // único camino era abrir "Editar" y encontrar la
                          // sección "Fuente de datos" a ciegas. Reusa onInfo
                          // (MetricInfoSheet ya tiene el CTA "Conectar con
                          // una fuente" cuando el metric_type es input sin
                          // source, ver MetricInfoSheet.tsx) en vez de sumar
                          // un prop nuevo solo para esto.
                          <button
                            type="button"
                            onClick={() => onInfo(def)}
                            className="inline-flex items-center gap-1 text-xs text-muted-foreground border border-dashed border-border rounded-full px-2 py-0.5 hover:text-primary-dark hover:border-primary/50 transition-colors"
                            title="Este dato se carga a mano. Conectalo a una fuente si ya la tenés."
                          >
                            <Zap size={10} strokeWidth={2} aria-hidden="true" />
                            Conectar fuente
                          </button>
                        )}
                        <button
                          onClick={() => onInfo(def)}
                          className="p-1.5 -m-1.5 text-muted-foreground hover:text-foreground"
                          aria-label={`Info sobre ${def.name}`}
                        >
                          <Info size={12} strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                    {months.map((_, i) => {
                      const month = i + 1;
                      const isEditing = !syncedFrom && editing?.metricId === def.id && editing?.month === month;
                      const pendKey = `${def.id}|${month}`;
                      const isPending = !syncedFrom && pending[pendKey] !== undefined;
                      const { display, multi, annotated } = cellValue(def.id, month);
                      return (
                        <td
                          key={month}
                          className={cn(
                            "px-1 py-1 text-right tabular-nums min-w-[4.5rem]",
                            isPending && "border border-foreground"
                          )}
                        >
                          {syncedFrom ? (
                            <span className={cn("block px-1.5 py-1 text-muted-foreground", display === "—" && "text-tertiary")}>
                              {display}
                            </span>
                          ) : multi ? (
                            <span
                              className="block px-1.5 py-1 text-muted-foreground"
                              title="Este mes tiene valores en varias monedas. Corregilos desde la vista mensual."
                            >
                              {display}
                              <span className="sr-only">. Este mes tiene valores en varias monedas. Corregilos desde la vista mensual.</span>
                            </span>
                          ) : isEditing ? (
                            <input
                              ref={inputRef}
                              type="number"
                              step={def.value_type === "count" ? 1 : "any"}
                              value={draft}
                              onChange={(e) => setDraft(e.target.value)}
                              onBlur={() => commit()}
                              onKeyDown={(e) => handleKey(e, def.id, month)}
                              className="w-full bg-background border border-foreground rounded-sm px-1.5 py-1 text-right text-sm outline-none"
                              aria-label={def.name}
                            />
                          ) : (
                            <button
                              onClick={() => startEdit(def.id, month, entries[def.id]?.[k(year, month)])}
                              className={cn(
                                "w-full text-right px-1.5 py-1 rounded-sm hover:bg-surface transition-all inline-flex items-center justify-end gap-1",
                                display === "—" && "text-tertiary"
                              )}
                              aria-label={isPending ? `${display}, cambio sin guardar` : annotated ? `${def.name}, ${display}` : undefined}
                            >
                              {display}
                              {isPending && (
                                <span className="h-1 w-1 rounded-full bg-foreground" aria-hidden="true" />
                              )}
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                  );
                })}
              </>
            )}

            {calcDefs.length > 0 && (
              <>
                <tr>
                  <td colSpan={13} className="px-4 py-2 text-[0.6875rem] uppercase tracking-wide text-muted-foreground bg-surface/40 border-t border-border">
                    Calculadas
                  </td>
                </tr>
                {calcDefs.map((def) => (
                  <tr key={def.id} className="border-t border-border/40">
                    <td className="px-3 py-2 sticky left-0 z-[1] bg-card">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {onTogglePrivacy && (
                          <PrivacyToggle
                            isPublic={privacy[def.id] ?? true}
                            onChange={(next) => onTogglePrivacy(def.id, next)}
                          />
                        )}
                        <span className="text-sm">
                          {def.name}
                          {calcSuffix(def.unit, def.name) && <span className="text-xs text-muted-foreground whitespace-nowrap">{"\u00a0"}{calcSuffix(def.unit, def.name)}</span>}
                        </span>
                        <button
                          onClick={() => onInfo(def)}
                          className="p-1.5 -m-1.5 text-muted-foreground hover:text-foreground"
                          aria-label={`Info sobre ${def.name}`}
                        >
                          <Info size={12} strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                    {months.map((_, i) => {
                      const month = i + 1;
                      const v = calcGrid.table[def.id][i];
                      const text = v === null ? "—" : calcCell(v, def.unit);
                      const pendingEval = v === null && evaluating && !!def.query && !def.formula_expression;
                      const isCarried = calcGrid.carried[def.id]?.[i] === true;
                      return (
                        <td key={month} className="px-1.5 py-2 text-right tabular-nums min-w-[4.5rem] text-muted-foreground">
                          {pendingEval ? (
                            <span role="status" aria-label="Calculando" className="inline-block h-3 w-10 rounded bg-muted animate-pulse align-middle" />
                          ) : isCarried ? (
                            <span
                              className="italic underline decoration-dotted underline-offset-4"
                              title="Arrastrado: valor de un mes anterior, este mes no tiene todos los datos cargados"
                            >
                              {text}
                              <span className="sr-only"> arrastrado del mes anterior</span>
                            </span>
                          ) : (
                            text
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </>
            )}
          </tbody>
        </table>
      </ScrollHint>

      {anyCarried && (
        <p className="text-xs text-muted-foreground mt-2">
          Arrastrado (cursiva y subrayado punteado): valor de un mes anterior. Ese mes no tiene todos los datos cargados.
        </p>
      )}

      {pendingCount > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 bg-foreground text-background rounded-full pl-5 pr-2 py-2 shadow-lg"
        >
          <span className="text-sm">
            {pendingCount} cambio{pendingCount === 1 ? "" : "s"} sin guardar
          </span>
          <button
            onClick={() => setPending({})}
            className="text-xs px-3 py-1 rounded-full hover:bg-background/10 transition-all"
          >
            Descartar
          </button>
          <Button
            size="sm"
            variant="secondary"
            onClick={save}
            className="rounded-full bg-background text-foreground hover:bg-background/90"
          >
            Guardar cambios
          </Button>
        </div>
      )}
    </div>
  );
}
