import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Info, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, IconButton } from "@/components/ds";
import { LoadError } from "@/components/LoadError";
import { PrivacyToggle } from "@/components/privacy/PrivacyToggle";
import type { MetricDef, InputsMap } from "@/lib/metrics";
import { sourceLabel, sourceSettingsPath } from "@/lib/metrics";
import { formatAmount, formatMetricNumber, formatMetricUnit, isMoneyUnit } from "@/lib/formatAmount";
import { NOT_APPLICABLE_HELP, NOT_APPLICABLE_LABEL, notApplicable } from "@/lib/metricApplicability";
import styles from "@/components/metrics/AnnualGrid.module.css";
import iconStyles from "@/styles/icon.module.css";
import { missingInputsFor, CARRIED_LEGEND } from "@/lib/metricInputs";
import { ScrollHint } from "@/components/metrics/ScrollHint";
import type { NumberFormat } from "@/lib/companySettings";
import { evalFormula } from "@/lib/formulaEngine";
import { toPeriodString } from "@/lib/metricPeriod";
import { periodLabel } from "@/lib/workbookDecisions";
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
  // columna del año. Sin esto, esas fórmulas dan "Sin dato" en todo el grid (no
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
  // list-records falló: los valores cargados son desconocidos, no "Sin dato". La grilla no se muestra ni se edita.
  recordsFailed?: boolean;
  onRetryRecords?: () => void;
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
  recordsFailed = false,
  onRetryRecords,
}: Props) {
  // pending edits keyed `metric_id|month` -> raw string
  const [pending, setPending] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<{ metricId: string; month: number } | null>(null);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Al cerrar la edición con el teclado, el foco vuelve a la celda (si no, cae en el documento).
  const returnFocusRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
      return;
    }
    const back = returnFocusRef.current;
    returnFocusRef.current = null;
    if (!back) return;
    back.focus();
    // Si el navegador aún la tiene oculta (acaba de dejar de ser invisible), se reintenta en el siguiente cuadro.
    if (document.activeElement !== back) requestAnimationFrame(() => back.focus());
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
    // Lo que el navegador no puede leer llega como "": no es un vaciado intencional. Se conserva el valor anterior y se avisa.
    if (inputRef.current?.validity.badInput) {
      const label = `${inputDefById[editing.metricId]?.name ?? "Un valor"} de ${periodLabel(toPeriodString(editing.month, year))}`;
      toast.error(`${label}: no pudimos leer ese número. Escríbelo solo con cifras.`);
      const previous = entries[editing.metricId]?.[k(year, editing.month)];
      setPending((p) => (pendKey in p || previous === undefined ? p : { ...p, [pendKey]: previous.toString() }));
      setEditing(next ?? null);
      if (next) {
        const pk = `${next.metricId}|${next.month}`;
        setDraft(pending[pk] ?? entries[next.metricId]?.[k(year, next.month)]?.toString() ?? "");
      }
      return;
    }
    setPending((p) => ({ ...p, [pendKey]: draft.trim() }));
    setEditing(next ?? null);
    if (next) {
      const pk = `${next.metricId}|${next.month}`;
      const current = entries[next.metricId]?.[k(year, next.month)];
      setDraft(pending[pk] ?? current?.toString() ?? "");
    }
  };

  const handleKey = (e: React.KeyboardEvent<HTMLInputElement>, metricId: string, month: number) => {
    // Solo se usa si la edición termina acá; con Tab a otra celda el foco sigue en el campo.
    const cellButton = e.currentTarget.closest("td")?.querySelector("button") ?? null;
    if (e.key === "Enter" || e.key === "Escape") returnFocusRef.current = cellButton;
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
          returnFocusRef.current = cellButton;
          commit();
          return;
        }
      } else if (nextMonth < 1) {
        nextMonth = 12;
        const ni = idx - 1;
        if (ni >= 0) nextMetric = editableInputDefs[ni].id;
        else {
          returnFocusRef.current = cellButton;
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
    if (d?.value_type === "money") return formatMetricNumber(n, "USD", numberFormat);
    if (d?.value_type === "percentage") return `${formatMetricNumber(n, "%", numberFormat)}%`;
    return formatAmount(n, { numberFormat, valueType: d?.value_type ?? null });
  };
  // Si el nombre ya termina en el código ("Revenue USD"), el sufijo no se repite.
  const withoutDup = (name: string, suffix: string | null): string | null =>
    suffix && name.trim().toLowerCase().endsWith(` ${suffix.toLowerCase()}`) ? null : suffix;
  const inputSuffix = (d: MetricDef): string | null => withoutDup(d.name, rowSuffix(d));
  // Con la unidad junto al nombre (moneda o meses), la celda lleva solo el número.
  const calcCell = (v: number, unit: string | null): string =>
    isMoneyUnit(unit) || unit === "meses" ? formatMetricNumber(v, unit, numberFormat) : formatMetricUnit(v, unit, numberFormat);
  const calcSuffix = (unit: string | null, name = ""): string | null => withoutDup(name, isMoneyUnit(unit) || unit === "meses" ? unit : null);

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
      return { display: pendVal === "" || isNaN(n) ? "Sin dato" : formatInput(metricId, n), pending: true, multi: false, annotated: false };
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
          .map(([cur, n]) => (cur === "none" ? `${formatMetricNumber(n, "USD", numberFormat)} sin moneda` : `${cur} ${formatMetricNumber(n, cur, numberFormat)}`))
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
      display: v === undefined ? "Sin dato" : formatInput(metricId, v),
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
  const { values: evaluatedValues, hasSourceData, loading: evaluating, error: evaluationError, retry: retryEvaluation } = useEvaluatedMetrics(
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
    // Un valor repetido de un mes anterior. Si el servidor informa has_source_data para la métrica, manda él
    // (false = sin dato de origen ese mes; true, null o ausente = no se marca). Sin ese dato, se deduce de los inputs
    // que la métrica necesita ese mes.
    const carried: Record<string, boolean[]> = {};
    const allDefs = [...allInputDefs, ...allCalcDefs];
    for (const def of calcDefs) {
      const row: (number | null)[] = [];
      const carriedRow: boolean[] = [];
      for (let month = 1; month <= 12; month++) {
        if (!def.formula_expression) {
          // Query-based (cambio de contrato 2026-08-10) — leído de
          // evaluate-metrics en vez de evaluado acá. Sin dato para ese mes
          // (o metric_id todavía sin pedir) renderiza "Sin dato", igual que un mes
          // sin cargar.
          const qv = evaluatedValues[def.id]?.[toPeriodString(month, year)] ?? null;
          row.push(qv);
          const serverFlags = hasSourceData?.[def.id];
          const hasSource = serverFlags ? serverFlags[toPeriodString(month, year)] : undefined;
          carriedRow.push(qv !== null && (serverFlags ? hasSource === false : missingInputsFor(def, allDefs, inputsForMonth(month), (off) => (month + off >= 1 && month + off <= 12 ? inputsForMonth(month + off) : null)).length > 0));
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
  }, [calcDefs, allCalcDefs, allInputDefs, entries, pending, year, rawFieldValuesByPeriod, evaluatedValues, hasSourceData]);

  const anyCarried = Object.values(calcGrid.carried).some((r) => r.some(Boolean));
  const anyNotApplicable = calcDefs.some((d) => calcGrid.table[d.id]?.some((v) => notApplicable(d, v)));
  const pendingCount = Object.keys(pending).length;

  const save = async () => {
    const changes: { metricId: string; year: number; month: number; value: number | null }[] = [];
    // Texto que no se lee como número: queda pendiente con aviso, no se descarta en silencio.
    const unreadable: { pk: string; label: string }[] = [];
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
        } else {
          unreadable.push({ pk, label: `${inputDefById[metricId]?.name ?? "Un valor"} de ${periodLabel(toPeriodString(month, year))}` });
        }
      }
    }
    if (unreadable.length === 1) toast.error(`${unreadable[0].label}: no pudimos leer ese número. Escríbelo solo con cifras.`);
    else if (unreadable.length > 1) toast.error(`No pudimos leer ${unreadable.length} números: ${unreadable.map((u) => u.label).join(", ")}. Escríbelos solo con cifras.`);
    const failed = await onSaveBatch(changes);
    const failedKeys = new Set(failed.map((f) => `${f.metricId}|${f.month}`));
    for (const u of unreadable) failedKeys.add(u.pk);
    setPending((prev) => {
      const next: Record<string, string> = {};
      for (const [pk, raw] of Object.entries(prev)) {
        if (failedKeys.has(pk)) next[pk] = raw;
      }
      return next;
    });
  };

  if (recordsFailed) {
    return <LoadError what="los valores de la tabla anual" onRetry={onRetryRecords ?? (() => {})} />;
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <IconButton variant="ghost" onClick={() => onYearChange(year - 1)} label="Año anterior" icon={<ChevronLeft aria-hidden="true" />} />
          <span className="text-base font-medium tabular-nums w-12 text-center">{year}</span>
          <IconButton variant="ghost" onClick={() => onYearChange(year + 1)} label="Año siguiente" icon={<ChevronRight aria-hidden="true" />} />
        </div>
      </div>

      {evaluationError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 mb-3 text-base text-danger">
          <span>No pudimos calcular las métricas.</span>
          <Button variant="secondary" size="sm" onClick={retryEvaluation}>
            Reintentar
          </Button>
        </div>
      )}

      <ScrollHint
        label="Tabla anual de métricas"
        className="border border-border rounded-btn bg-surface-card"
        scrollClassName="scroll-pl-field-lg rounded-btn focus-visible:outline-none focus-visible:shadow-focus [&::-webkit-scrollbar]:h-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border"
      >
        <table className="w-full text-base">
          <thead>
            <tr className="text-xs text-text-secondary border-b border-border">
              <th className="text-left font-normal px-3 py-3 sticky left-0 bg-surface-card z-10 min-w-field-lg">
                Métrica
              </th>
              {months.map((m, i) => (
                <th key={i} className="text-right font-normal px-2 py-3 tabular-nums min-w-field-xs">
                  {m}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {inputDefs.length > 0 && (
              <>
                <tr>
                  <td colSpan={13} className="px-4 py-2 text-xs font-medium text-text-secondary bg-surface-sidebar">
                    Inputs
                  </td>
                </tr>
                {inputDefs.map((def) => {
                  const syncedFrom = sourceLabel(def.source);
                  const settingsPath = sourceSettingsPath(def.source, def.source_connection_id);
                  return (
                  <tr key={def.id} className="border-t border-border">
                    <td className={cn("px-3 py-2 sticky left-0 z-10 bg-surface-card", styles.nameCell)}>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {onTogglePrivacy && (
                          <PrivacyToggle
                            isPublic={privacy[def.id] ?? true}
                            onChange={(next) => onTogglePrivacy(def.id, next)}
                          />
                        )}
                        <span className="text-base">
                          {def.name}
                          {inputSuffix(def) && <span className="text-xs text-text-secondary whitespace-nowrap">{"\u00a0"}{inputSuffix(def)}</span>}
                        </span>
                        {/* La acción de conectar una fuente vive en el detalle de la métrica: acá solo
                            se escribe de dónde viene, sin pastilla (D49). */}
                        {syncedFrom &&
                          (settingsPath ? (
                            <Link
                              to={settingsPath}
                              className="text-xs text-text-secondary underline underline-offset-2 hover:text-text"
                              title="Ir a la conexión"
                            >
                              Viene de la planilla {syncedFrom}
                            </Link>
                          ) : (
                            <span className="text-xs text-text-secondary">Viene de la planilla {syncedFrom}</span>
                          ))}
                        <button
                          onClick={() => onInfo(def)}
                          className="hit-target p-2 -m-2 text-text-secondary hover:text-text"
                          aria-label={`Info sobre ${def.name}`}
                        >
                          <Info className={iconStyles.icon} aria-hidden="true" />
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
                            "relative px-1 py-1 text-right tabular-nums whitespace-nowrap min-w-field-xs"
                          )}
                        >
                          {syncedFrom ? (
                            <span className={cn("block px-2 py-1 text-text-secondary", display === "Sin dato" && "text-text-secondary")}>
                              {display}
                            </span>
                          ) : multi ? (
                            <span
                              className="block px-2 py-1 text-text-secondary"
                              title="Este mes tiene valores en varias monedas. Corrígelos desde la vista mensual."
                            >
                              {display}
                              <span className="sr-only">. Este mes tiene valores en varias monedas. Corrígelos desde la vista mensual.</span>
                            </span>
                          ) : (
                            <>
                              {/* Editando, el valor sigue en el flujo (invisible) para que la columna no cambie de ancho. */}
                              <button
                                onClick={() => startEdit(def.id, month, entries[def.id]?.[k(year, month)])}
                                className={cn(
                                  "hit-target w-full text-right px-2 py-1 rounded-btn hover:bg-surface-sidebar transition-colors inline-flex items-center justify-end gap-1",
                                  display === "Sin dato" && "text-text-secondary",
                                  isEditing && "invisible",
                                  isPending && styles.pendingButton
                                )}
                                aria-label={isPending ? `${display}, cambio sin guardar` : annotated ? `${def.name}, ${display}` : undefined}
                              >
                                {display}
                                {isPending && (
                                  <span className="h-1 w-1 rounded-full bg-text" aria-hidden="true" />
                                )}
                              </button>
                              {isEditing && (
                                <span className="absolute inset-1 flex">
                                  <input
                                    ref={inputRef}
                                    type="number"
                                    step={def.value_type === "count" ? 1 : "any"}
                                    value={draft}
                                    onChange={(e) => setDraft(e.target.value)}
                                    onBlur={() => commit()}
                                    onKeyDown={(e) => handleKey(e, def.id, month)}
                                    className={cn(styles.cellInput, "w-full min-w-0 bg-bg border border-text rounded-btn px-2 text-right text-base outline-none")}
                                    aria-label={def.name}
                                  />
                                </span>
                              )}
                            </>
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
                  <td colSpan={13} className="px-4 py-2 text-xs font-medium text-text-secondary bg-surface-sidebar border-t border-border">
                    Calculadas
                  </td>
                </tr>
                {calcDefs.map((def) => (
                  <tr key={def.id} className="border-t border-border">
                    <td className={cn("px-3 py-2 sticky left-0 z-10 bg-surface-card", styles.nameCell)}>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {onTogglePrivacy && (
                          <PrivacyToggle
                            isPublic={privacy[def.id] ?? true}
                            onChange={(next) => onTogglePrivacy(def.id, next)}
                          />
                        )}
                        <span className="text-base">
                          {def.name}
                          {calcSuffix(def.unit, def.name) && <span className="text-xs text-text-secondary whitespace-nowrap">{"\u00a0"}{calcSuffix(def.unit, def.name)}</span>}
                        </span>
                        <button
                          onClick={() => onInfo(def)}
                          className="hit-target p-2 -m-2 text-text-secondary hover:text-text"
                          aria-label={`Info sobre ${def.name}`}
                        >
                          <Info className={iconStyles.icon} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                    {months.map((_, i) => {
                      const month = i + 1;
                      const v = calcGrid.table[def.id][i];
                      const isNotApplicable = notApplicable(def, v);
                      const text = v === null ? "Sin dato" : calcCell(v, def.unit);
                      const pendingEval = v === null && evaluating && !!def.query && !def.formula_expression;
                      const isCarried = calcGrid.carried[def.id]?.[i] === true;
                      return (
                        <td key={month} className="px-2 py-2 text-right tabular-nums min-w-field-xs text-text-secondary">
                          {pendingEval ? (
                            <span role="status" aria-label="Calculando" className="inline-block h-3 w-btn-lg rounded-btn bg-surface-sidebar animate-pulse align-middle" />
                          ) : isNotApplicable ? (
                            <span title={NOT_APPLICABLE_HELP}>
                              {NOT_APPLICABLE_LABEL}
                              <span className="sr-only">. {NOT_APPLICABLE_HELP}</span>
                            </span>
                          ) : isCarried ? (
                            <span
                              className="italic underline decoration-dotted underline-offset-4"
                              title={CARRIED_LEGEND}
                            >
                              {text}
                              <span className="sr-only">. {CARRIED_LEGEND}</span>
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

      {anyNotApplicable && <p className="text-xs text-text-secondary mt-2">{NOT_APPLICABLE_HELP}</p>}

      {anyCarried && (
        <p className="text-xs text-text-secondary mt-2">
          {CARRIED_LEGEND} (cursiva y subrayado punteado).
        </p>
      )}

      {pendingCount > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 whitespace-nowrap bg-surface-card text-text border border-border-strong rounded-card pl-5 pr-3 py-2"
        >
          <span className="text-base">
            {pendingCount} cambio{pendingCount === 1 ? "" : "s"} sin guardar
          </span>
          <Button size="sm" variant="ghost" onClick={() => setPending({})}>
            Descartar
          </Button>
          <Button size="sm" variant="secondary" onClick={save}>
            Guardar cambios
          </Button>
        </div>
      )}
    </div>
  );
}
