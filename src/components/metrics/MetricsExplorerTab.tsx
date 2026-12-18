import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useSearchParams, type NavigateFunction } from "react-router-dom";
import { useUrlPatch, useUrlState } from "@/hooks/useUrlState";
import { InputsPanel } from "@/components/metrics/InputsPanel";
import { CalculatedMetricsGrid } from "@/components/metrics/CalculatedMetricsGrid";
import { MetricInfoSheet, type MetricHistoryPoint } from "@/components/metrics/MetricInfoSheet";
import { AnnualGrid } from "@/components/metrics/AnnualGrid";
import { MetricsManager } from "@/components/metrics/MetricsManager";
import { MetricPropertyPanel } from "@/components/metrics/MetricPropertyPanel";
import { PeriodSelect } from "@/components/metrics/PeriodSelect";
import { ScrollHint } from "@/components/metrics/ScrollHint";
import { LoadingState } from "@/components/LoadingState";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ds";
import { SkeletonSection } from "@/components/SkeletonSection";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LayoutGrid, Table2, ListChecks, PencilLine, BarChart3 } from "lucide-react";
import iconStyles from "@/styles/icon.module.css";
import { type MetricDef, type RawField, sourceLabel } from "@/lib/metrics";
import { evalFormula } from "@/lib/formulaEngine";
import { periodKey, prevMonth, toPeriodString, periodRange, parsePeriodString } from "@/lib/metricPeriod";
import { lastCompletePeriod } from "@/lib/variation";
import { periodLabel } from "@/lib/workbookDecisions";
import { RAW_INPUT_KEYS } from "@/lib/financialReports";
import { useRawFieldValues } from "@/hooks/useRawFieldValues";
import { useMetricReportData } from "@/hooks/useMetricReportData";
import { useFinancialMetrics, type UndoOffer } from "@/hooks/useFinancialMetrics";
import { usageOf } from "@/lib/metricUsage";
import { RecordHistoryDialog } from "@/components/metrics/RecordHistoryDialog";
import { useCompanySettings } from "@/hooks/useCompanySettings";
import { useMemberNames } from "@/hooks/useMemberNames";
import { useMemberPermissions } from "@/hooks/useMemberPermissions";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { MANUAL_FORM_PAUSED_MESSAGE } from "@/lib/financialData";
import { labelForCategory } from "@/lib/metricCategories";

type ViewMode = "annual" | "monthly";
const VIEW_KEY = "cv:metrics:view";

// "data" = cargar/ver valores (tabs, anual/mensual), la pantalla por defecto:
// quien entra al Explorador viene a cargar sus números. "manage" = "Todas las
// métricas" (catálogo + panel de una métrica); no se recuerda entre visitas.
type PageMode = "data" | "manage";

type Props = {
  companyId: string | null;
  isOwner: boolean;
  // Dueño y plan con planillas: habilita ofrecer "Conectar con una fuente".
  canConnectSource?: boolean;
  metricId?: string;
  navigate: NavigateFunction;
  rawFields: RawField[];
  onOpenAssistant: () => void;
  onDataChanged: () => void;
};

// Explorador — fusión de los antiguos modos "data"/"manage" de Metrics.tsx
// (relocalización mecánica, no una reescritura: mismo estado, mismos
// componentes, mismo comportamiento verificado). MetricInfoSheet y
// MetricPropertyPanel viven acá porque su estado (openInfo/selectedMetric)
// es puramente de este tab. financial (useFinancialMetrics) se sigue
// llamando acá mismo, no como prop del shell — su rango depende de
// year/period/view, que son estado local de este tab (igual que en la
// página original), así que compartirlo con Overview/Salud de datos
// significaría acoplar su navegación de período a la de ellos. Costo
// aceptado: al entrar a este tab se dispara un fetch propio (cacheado por
// react-query aparte del de más arriba) — prioridad fue no tocar el
// comportamiento ya verificado de Explorador, marcado como el de mayor
// riesgo de regresión en el plan.
export function MetricsExplorerTab({ companyId, isOwner, canConnectSource = false, metricId, navigate, rawFields, onOpenAssistant, onDataChanged }: Props) {
  // D70: el dueño decide si los miembros corrigen valores. El servidor lo evalúa igual en cada corrección.
  const { user_id: currentUserId } = useAuth();
  const { permissions: memberPerms } = useMemberPermissions(companyId, !isOwner);
  const canEditValues = isOwner || memberPerms?.edit_values === true;
  // Vista, categoría y período viven en la URL (?vista=anual|mensual, ?categoria=, ?mes=YYYY-MM, ?anio=YYYY):
  // se puede compartir el enlace y recargar sin perder el lugar. Vista y categoría hacen push; mes y año, replace.
  // Sin ?vista=, la última vista elegida (localStorage) es solo el valor por defecto.
  const storedView = (typeof window !== "undefined" && localStorage.getItem(VIEW_KEY)) as ViewMode | null;
  const [vistaParam, setVistaParam, { invalid: vistaInvalida }] = useUrlState<"anual" | "mensual">(
    "vista",
    storedView === "monthly" ? "mensual" : "anual",
    { allowed: ["anual", "mensual"] },
  );
  const view: ViewMode = vistaParam === "mensual" ? "monthly" : "annual";
  const setView = (v: ViewMode) => setVistaParam(v === "monthly" ? "mensual" : "anual");
  const [categoriaParam, setCategoriaParam] = useUrlState<string>("categoria", "revenue");
  const activeCat = categoriaParam;
  const setActiveCat = (c: string) => setCategoriaParam(c);
  const patchUrl = useUrlPatch();
  const [mesParam] = useUrlState<string>("mes", "");
  const [anioParam] = useUrlState<string>("anio", "");
  // useUrlState solo informa "invalid" con `allowed`; mes y año tienen formato, no lista: se calcula acá con la misma regla que los usa.
  const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
  const ANIO_RE = /^\d{4}$/;
  const mesInvalido = mesParam !== "" && !MES_RE.test(mesParam) ? mesParam : null;
  const anioInvalido = anioParam !== "" && !ANIO_RE.test(anioParam) ? anioParam : null;
  // Regla 9: un valor inválido muestra el por defecto con un aviso concreto.
  useEffect(() => {
    if (vistaInvalida) toast.info(`No reconocemos la vista "${vistaInvalida}". Mostramos la vista ${view === "monthly" ? "mensual" : "anual"}.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vistaInvalida]);
  useEffect(() => {
    if (mesInvalido) toast.info(`No reconocemos el mes "${mesInvalido}". Mostramos el último mes cerrado.`);
    if (anioInvalido) toast.info(`No reconocemos el año "${anioInvalido}". Mostramos el año actual.`);
  }, [mesInvalido, anioInvalido]);
  // Sin ?mes= válido, el último mes cerrado: el mes en curso está incompleto. La fecha se lee al renderizar.
  const closedMonth = parsePeriodString(lastCompletePeriod());
  const mesValido = MES_RE.test(mesParam);
  const period = mesValido
    ? { month: Number(mesParam.slice(5)), year: Number(mesParam.slice(0, 4)) }
    : { month: closedMonth.m, year: closedMonth.y };
  const year = ANIO_RE.test(anioParam) ? Number(anioParam) : new Date().getFullYear();
  const setPeriod = (p: { month: number; year: number }) =>
    patchUrl({ mes: `${p.year}-${String(p.month).padStart(2, "0")}` }, { replace: true });
  const setYear = (y: number) => patchUrl({ anio: String(y) }, { replace: true });
  const [pageMode, setPageMode] = useState<PageMode>("data");
  const [creatingNew, setCreatingNew] = useState(false);
  const [openInfo, setOpenInfo] = useState<MetricDef | null>(null);
  const [fulfillingRequirement, setFulfillingRequirement] = useState<import("@/lib/metricRequirements").FundRequiredMetricRow | null>(null);

  const financialRange = useMemo(
    () => periodRange(view === "annual" ? { month: 12, year } : period, 24),
    [view, year, period]
  );
  const financial = useFinancialMetrics(companyId, financialRange);
  const companySettings = useCompanySettings();
  const memberName = useMemberNames(companyId);
  // Valor ofrecido para deshacer desde el aviso. Lleva su propio rótulo: cambiar de mes o de vista no lo reescribe.
  const [undoOffer, setUndoOffer] = useState<UndoOffer | null>(null);
  const offerUndo = (o: UndoOffer) => setUndoOffer(o);

  // Handoff desde Overview > FundRequiredMetricsSection ("Crear métrica para
  // cumplir esto"): llega acá como ?tab=explorer&fulfill=<requirement_id> en
  // vez de estado compartido — Overview y Explorador tienen cada uno su
  // propio useFinancialMetrics (ver comentario arriba), así que no hay
  // estado de React en común para pasar directo.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const fulfillId = searchParams.get("fulfill");
    if (!fulfillId || financial.loading) return;
    const row = financial.fundRequired.find((r) => r.requirement_id === fulfillId);
    if (row) {
      setFulfillingRequirement(row);
      setCreatingNew(true);
      setPageMode("manage");
    }
    const next = new URLSearchParams(searchParams);
    next.delete("fulfill");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, financial.loading, financial.fundRequired]);

  useEffect(() => {
    localStorage.setItem(VIEW_KEY, view);
  }, [view]);

  useEffect(() => {
    if (metricId) setPageMode("manage");
  }, [metricId]);

  // "Cargar" en una tarjeta calculada que no tiene datos: lleva a la fila de la métrica que falta.
  const [rowToFocus, setRowToFocus] = useState<string | null>(null);
  const goToInputRow = (m: MetricDef) => {
    setActiveCat(m.category);
    setView("monthly");
    setRowToFocus(m.id);
  };
  useEffect(() => {
    if (!rowToFocus || financial.loading || view !== "monthly") return;
    const el = document.getElementById(`fila-${rowToFocus}`);
    if (!el) {
      setRowToFocus(null);
      return;
    }
    el.scrollIntoView({ block: "center" });
    el.focus({ preventScroll: true });
    setRowToFocus(null);
  }, [rowToFocus, financial.loading, view, activeCat]);

  // Handoff desde Overview ("Cargar" en "Te falta cargar"): ?tab=explorer&load=<metric_id>
  // lleva a la fila de esa métrica de carga. Un ?scenario=1 viejo en la URL no hace nada.
  useEffect(() => {
    const loadId = searchParams.get("load");
    if (!loadId || financial.loading) return;
    const target = financial.metrics.find((m) => m.id === loadId);
    setPageMode("data");
    // ?period=YYYY-MM (desde el reporte): la carga se abre en ese mes. Un valor inválido se ignora.
    const periodParam = searchParams.get("period");
    let periodPatch: Record<string, string> = {};
    if (periodParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(periodParam)) {
      const [py, pm] = periodParam.split("-").map(Number);
      periodPatch = { mes: periodParam, anio: String(py) };
      void pm;
    }
    // La vista y la categoría se escriben en la misma actualización de la URL (no se pisan con la de abajo).
    const handoff: Record<string, string> = target ? { vista: "mensual", categoria: target.category } : {};
    if (target) setRowToFocus(target.id);
    const next = new URLSearchParams(searchParams);
    next.delete("load");
    next.delete("period");
    for (const [k, v] of Object.entries({ ...periodPatch, ...handoff })) next.set(k, v);
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, financial.loading, financial.metrics]);

  const selectedMetric = metricId ? (financial.metrics.find((m) => m.id === metricId) ?? null) : null;

  useEffect(() => {
    if (!metricId || financial.loading || financial.refreshing) return;
    if (!financial.metrics.some((m) => m.id === metricId)) {
      toast.error("No encontramos esa métrica. Puede que se haya eliminado.");
      navigate("/metrics?tab=explorer", { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metricId, financial.loading, financial.refreshing, financial.metrics]);

  const financialCategoryTabs = useMemo(() => {
    const minOrder = new Map<string, number>();
    for (const m of financial.metrics) {
      const current = minOrder.get(m.category);
      if (current === undefined || m.order_index < current) minOrder.set(m.category, m.order_index);
    }
    return Array.from(minOrder.entries())
      .sort((a, b) => a[1] - b[1])
      .map(([id]) => ({ id, label: labelForCategory(id) }));
  }, [financial.metrics]);

  useEffect(() => {
    if (financial.loading || financialCategoryTabs.length === 0) return;
    if (!financialCategoryTabs.some((c) => c.id === categoriaParam)) {
      const fallback = financialCategoryTabs[0];
      if (categoriaParam !== "revenue") toast.info(`No encontramos la categoría "${categoriaParam}". Mostramos ${fallback.label}.`);
      setCategoriaParam(fallback.id, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [financial.loading, financialCategoryTabs, categoriaParam]);

  const inputKeySuggestions = useMemo(() => {
    const keys = new Set<string>(RAW_INPUT_KEYS);
    for (const m of financial.metrics) {
      if (m.metric_type === "input" && m.input_key) keys.add(m.input_key);
    }
    return Array.from(keys);
  }, [financial.metrics]);

  // Métricas calculadas que usan directamente un dato de carga (se recalculan si ese dato cambia).
  const calculatedUsing = (inputKey: string | null | undefined): string[] => {
    const def = financial.metrics.find((m) => m.metric_type === "input" && m.input_key === inputKey);
    return def ? usageOf(def, financial.metrics, []).calculatedBy.map((m) => m.name) : [];
  };

  const allCalcDefs = useMemo(() => financial.metrics.filter((m) => m.metric_type === "calculated"), [financial.metrics]);

  const financialSaveAnnualBatch = async (
    changes: { metricId: string; year: number; month: number; value: number | null }[]
  ): Promise<{ metricId: string; month: number }[]> => {
    if (changes.length === 0) return [];
    const synced = changes.filter((c) => sourceLabel(financial.metrics.find((m) => m.id === c.metricId)?.source ?? null));
    const editable = changes.filter((c) => !sourceLabel(financial.metrics.find((m) => m.id === c.metricId)?.source ?? null));
    if (synced.length > 0) {
      toast.error(
        synced.length === 1
          ? "1 campo se sincroniza automáticamente, no se puede cargar a mano."
          : `${synced.length} campos se sincronizan automáticamente, no se pueden cargar a mano.`
      );
    }
    const cleared = editable.filter((c) => c.value === null);
    const nonNull = editable.filter((c) => c.value !== null);
    const idFor = (c: { metricId: string; year: number; month: number }) => {
      const key = financial.inputKeyByMetricId[c.metricId];
      return key ? financial.recordIds[toPeriodString(c.month, c.year)]?.[key] : undefined;
    };
    // Un valor que ya existe se corrige o se elimina por su id (queda auditado); el resto se carga como valor nuevo.
    const toSave = nonNull.filter((c) => !idFor(c));
    const failedExisting: { metricId: string; month: number }[] = [];
    let existingDone = 0;
    for (const c of nonNull.filter((c) => idFor(c))) {
      const key = financial.inputKeyByMetricId[c.metricId];
      const ok = await financial.correctValue(toPeriodString(c.month, c.year), key, c.value as number, { silent: true });
      if (ok) existingDone++;
      else failedExisting.push({ metricId: c.metricId, month: c.month });
    }
    for (const c of cleared) {
      if (!idFor(c)) continue; // sin valor cargado no hay nada para eliminar
      const key = financial.inputKeyByMetricId[c.metricId];
      const ok = await financial.removeValue(toPeriodString(c.month, c.year), key, { silent: true });
      if (ok) existingDone++;
      else failedExisting.push({ metricId: c.metricId, month: c.month });
    }
    // Un envío por período y moneda: las métricas de dinero llevan la moneda de la métrica o, si no tiene, la base de la empresa.
    const baseCurrency = companySettings.settings?.base_currency ?? null;
    const byPeriod = new Map<string, { year: number; month: number; currency: string | null; values: Record<string, number> }>();
    for (const c of toSave) {
      const inputKey = financial.inputKeyByMetricId[c.metricId];
      if (!inputKey) continue;
      const def = financial.metrics.find((m) => m.id === c.metricId);
      const currency = def?.value_type === "money" ? def.currency ?? baseCurrency : null;
      const pk = `${c.year}-${c.month}|${currency ?? ""}`;
      if (!byPeriod.has(pk)) byPeriod.set(pk, { year: c.year, month: c.month, currency, values: {} });
      byPeriod.get(pk)!.values[inputKey] = c.value as number;
    }
    // synced/cleared nunca se van a poder guardar (bloqueo estructural, ya
    // explicado en el toast de arriba) — no tiene sentido dejarlos
    // "pendientes" para reintentar. Los de toSave que fallen sí quedan en
    // `failed`: son la única categoría con chance real de guardarse después
    // (ej. una vez que soporte reactive la carga manual, ver
    // useFinancialMetrics.ts `notEnabled`) — perder el valor tipeado ahí
    // obligaba a escribirlo de nuevo a ciegas. Encontrado en vivo 2026-09-03.
    const failed: { metricId: string; month: number }[] = [];
    let anyFailed = false;
    for (const { year: y, month: m, currency, values } of byPeriod.values()) {
      const ok = await financial.submitValues(toPeriodString(m, y), values, "actual", currency);
      if (!ok) {
        anyFailed = true;
        for (const inputKey of Object.keys(values)) {
          const def = financial.metrics.find((d) => d.input_key === inputKey);
          if (def) failed.push({ metricId: def.id, month: m });
        }
        continue;
      }
      for (const [inputKey, value] of Object.entries(values)) {
        const def = financial.metrics.find((d) => d.input_key === inputKey);
        if (def) financial.applyLocalEntry(def.id, m, y, value);
      }
    }
    const savedCount = toSave.length + existingDone;
    if (!anyFailed && failedExisting.length === 0 && savedCount > 0) {
      toast.success(`${savedCount} cambio${savedCount === 1 ? "" : "s"} guardado${savedCount === 1 ? "" : "s"}`);
    }
    return [...failed, ...failedExisting];
  };

  const inputDefs = useMemo(
    () => financial.metrics.filter((m) => m.metric_type === "input" && m.category === activeCat),
    [financial.metrics, activeCat]
  );
  const calcDefs = useMemo(
    () => financial.metrics.filter((m) => m.metric_type === "calculated" && m.category === activeCat),
    [financial.metrics, activeCat]
  );
  const { allInputDefs, inputsForPeriod, currentInputs, prevInputs, prev, historyInputs, formulaHistory, baseRawFieldPeriods } =
    useMetricReportData({ metrics: financial.metrics, entries: financial.entries, period });

  const allFormulas = useMemo(() => allCalcDefs.map((d) => d.formula_expression), [allCalcDefs]);
  const rawFieldPeriods = useMemo(() => {
    const set = new Set(baseRawFieldPeriods);
    for (let m = 1; m <= 12; m++) set.add(toPeriodString(m, year));
    return Array.from(set);
  }, [year, baseRawFieldPeriods]);
  const { valuesByPeriod: rawFieldValuesByPeriod } = useRawFieldValues(companyId, rawFieldPeriods, allFormulas);

  const infoHistory = useMemo<MetricHistoryPoint[]>(() => {
    if (!openInfo) return [];
    const out: MetricHistoryPoint[] = [];
    const closed = parsePeriodString(lastCompletePeriod());
    let m = closed.m;
    let y = closed.y;
    for (let i = 0; i < 12; i++) {
      let v: number | null = null;
      if (openInfo.metric_type === "input" && openInfo.input_key) {
        const raw = financial.entries[openInfo.id]?.[periodKey(m, y)];
        if (raw !== undefined) v = raw;
      } else if (openInfo.metric_type === "calculated" && openInfo.formula_expression) {
        const inp = inputsForPeriod(m, y);
        v = evalFormula(openInfo.formula_expression, inp, [], allCalcDefs, rawFieldValuesByPeriod[toPeriodString(m, y)] ?? {});
      }
      if (v !== null && v !== undefined) out.unshift({ year: y, month: m, value: v });
      const p = prevMonth(m, y);
      m = p.m;
      y = p.y;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openInfo, financial.entries, allInputDefs, rawFieldValuesByPeriod]);

  // Categoría sin métricas: solo quien administra la startup puede agregarlas (así lo exige el servidor).
  const emptyCategory = (
    <EmptyState
      icon={BarChart3}
      title="Aquí verás las métricas de esta categoría"
      description={
        isOwner
          ? "Con ellas cargas tus números y sigues su evolución. Todavía no hay ninguna activa."
          : "Con ellas se siguen los números de tu startup. Aparecen cuando quien la administra agregue una."
      }
      action={
        isOwner
          ? {
              label: "Agregar métrica",
              onClick: () => {
                setPageMode("manage");
                setFulfillingRequirement(null);
                setCreatingNew(true);
              },
            }
          : undefined
      }
    />
  );

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div className="flex items-center gap-2 flex-wrap">
          {pageMode === "data" && view === "monthly" && <PeriodSelect period={period} onChange={setPeriod} />}
          {pageMode === "data" && (
            <Tabs value={view} onValueChange={(v) => setView(v as "annual" | "monthly")}>
              <TabsList className="h-auto gap-1 bg-transparent p-0">
                <TabsTrigger value="annual" title="Vista anual" className="min-h-btn-md hit-target gap-2 rounded-btn px-3 text-base font-medium text-text-secondary hover:text-text data-[state=active]:bg-btn-primary-bg data-[state=active]:text-btn-primary-text focus-visible:shadow-focus">
                  <Table2 className={iconStyles.icon} aria-hidden="true" /> Anual
                </TabsTrigger>
                <TabsTrigger value="monthly" title="Vista mensual" className="min-h-btn-md hit-target gap-2 rounded-btn px-3 text-base font-medium text-text-secondary hover:text-text data-[state=active]:bg-btn-primary-bg data-[state=active]:text-btn-primary-text focus-visible:shadow-focus">
                  <LayoutGrid className={iconStyles.icon} aria-hidden="true" /> Mensual
                </TabsTrigger>
              </TabsList>
            </Tabs>
          )}
        </div>
        {pageMode === "data" ? (
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="secondary" onClick={() => setPageMode("manage")}>
              <ListChecks className={iconStyles.icon} aria-hidden="true" /> Todas las métricas
            </Button>
          </div>
        ) : (
          <Button variant="primary"
           
            onClick={() => {
              setPageMode("data");
              if (metricId) navigate("/metrics?tab=explorer");
            }}
          >
            <PencilLine className={iconStyles.icon} aria-hidden="true" /> Cargar mis números
          </Button>
        )}
      </div>

      {pageMode === "data" && (
        <>
          <ScrollHint className="border-b border-border mb-8" scrollClassName="flex gap-1">
            <Tabs value={activeCat} onValueChange={setActiveCat}>
              <TabsList className="h-auto gap-1 bg-transparent p-0">
                {financialCategoryTabs.map((c) => (
                  <TabsTrigger key={c.id} value={c.id} className="shrink-0 min-h-btn-md hit-target gap-2 rounded-btn px-3 text-base font-medium text-text-secondary hover:text-text data-[state=active]:bg-btn-primary-bg data-[state=active]:text-btn-primary-text focus-visible:shadow-focus">
                    {c.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </ScrollHint>

          {financial.notEnabled && (
            <div className="border border-border rounded-card p-4 mb-6 text-base text-text-secondary bg-surface-sidebar" aria-live="polite">
              {MANUAL_FORM_PAUSED_MESSAGE}
            </div>
          )}

          <div key={`${activeCat}-${view}`}>
            {financial.loading || companySettings.isLoading ? (
              // Un solo cargador: sin las métricas o sin el formato de la startup no se muestran cifras, porque podrían
              // leerse con otra numeración (ADR-0069). Es la forma de lo que viene (filas de carga y tabla), no un gráfico.
              <SkeletonSection label="Cargando tus métricas" rows={6} columns={4} />
            ) : view === "annual" ? (
              inputDefs.length === 0 && calcDefs.length === 0 ? (
                emptyCategory
              ) : (
                <AnnualGrid
                  year={year}
                  onYearChange={setYear}
                  inputDefs={inputDefs}
                  calcDefs={calcDefs}
                  allInputDefs={allInputDefs}
                  allCalcDefs={allCalcDefs}
                  entries={financial.entries}
                  onSaveBatch={financialSaveAnnualBatch}
                  privacy={financial.privacy}
                  onTogglePrivacy={isOwner ? financial.togglePrivacy : undefined}
                  onInfo={setOpenInfo}
                  rawFieldValuesByPeriod={rawFieldValuesByPeriod}
                  companyId={companyId}
                  numberFormat={companySettings.settings?.number_format ?? null}
                  currencies={financial.currencies}
                  valuesByCurrency={financial.valuesByCurrency}
                />
              )
            ) : (
              <div className="space-y-8">
                {inputDefs.length > 0 && (
                  <InputsPanel
                    key={toPeriodString(period.month, period.year)}
                    period={toPeriodString(period.month, period.year)}
                    inputs={inputDefs}
                    values={currentInputs}
                    numberFormat={companySettings.settings?.number_format ?? null}
                    settingsLoading={companySettings.isLoading}
                    onSubmit={(key, text, currency, editPeriod) => financial.submitText(editPeriod, key, text, currency)}
                    onReload={financial.refresh}
                    currencies={financial.currencies[toPeriodString(period.month, period.year)]}
                    valuesByCurrency={financial.valuesByCurrency[toPeriodString(period.month, period.year)]}
                    companyId={companyId}
                    recordMeta={financial.recordMeta[toPeriodString(period.month, period.year)]}
                    recordMetaByCurrency={financial.recordMetaByCurrency?.[toPeriodString(period.month, period.year)]}
                    timezone={companySettings.settings?.timezone ?? null}
                    memberName={memberName}
                    canUndo={canEditValues}
                    undoOnlyBy={isOwner ? undefined : currentUserId}
                    currentUserId={currentUserId}
                    baseCurrency={companySettings.settings?.base_currency ?? null}
                    askReasonForOthers={!isOwner}
                    onInfo={setOpenInfo}
                    privacy={financial.privacy}
                    onTogglePrivacy={isOwner ? financial.togglePrivacy : undefined}
                    recordIds={financial.recordIds[toPeriodString(period.month, period.year)]}
                    recordIdsByCurrency={financial.recordIdsByCurrency[toPeriodString(period.month, period.year)]}
                    calculatedUsing={calculatedUsing}
                    periodLabel={periodLabel(toPeriodString(period.month, period.year))}
                    onCorrect={
                      canEditValues
                        ? async (key, value, recordId, currency, reason) => {
                            const failure: { message: string | null } = { message: null };
                            const ok = await financial.correctValue(toPeriodString(period.month, period.year), key, value, {
                              recordId,
                              currency,
                              reason,
                              onUndo: offerUndo,
                              onError: (m) => {
                                failure.message = m;
                              },
                            });
                            return ok ? true : failure.message ?? false;
                          }
                        : undefined
                    }
                    onRemove={isOwner ? (key, recordId, currency) => financial.removeValue(toPeriodString(period.month, period.year), key, { recordId, currency, onUndo: offerUndo }) : undefined}
                  />
                )}

                {calcDefs.length > 0 && (
                  <CalculatedMetricsGrid
                    metrics={calcDefs}
                    currentInputs={currentInputs}
                    prevInputs={prevInputs}
                    historyInputs={historyInputs}
                    formulaHistory={formulaHistory}
                    inputDefs={allInputDefs}
                    calcDefs={allCalcDefs}
                    rawFieldValues={rawFieldValuesByPeriod[toPeriodString(period.month, period.year)] ?? {}}
                    prevRawFieldValues={rawFieldValuesByPeriod[toPeriodString(prev.m, prev.y)] ?? {}}
                    companyId={companyId}
                    period={period}
                    onInfo={setOpenInfo}
                    privacy={financial.privacy}
                    onTogglePrivacy={isOwner ? financial.togglePrivacy : undefined}
                    onLoadInput={goToInputRow}
                    numberFormat={companySettings.settings?.number_format ?? null}
                  />
                )}

                {inputDefs.length === 0 && calcDefs.length === 0 && emptyCategory}
              </div>
            )}
          </div>

          {/* En táctil no hay tooltip: el significado del ojo y del candado va escrito. */}
          {isOwner && !financial.loading && inputDefs.length + calcDefs.length > 0 && (
            <p className="text-xs text-text-secondary mt-3">
              El ojo indica que un fondo puede verla si la incluyes en un reporte compartido; el candado, que solo la ve tu equipo.
            </p>
          )}

        </>
      )}

      {pageMode === "manage" &&
        (financial.loading ? (
          <LoadingState variant="centered" className="py-12" />
        ) : (
          <MetricsManager
            canCreate={isOwner}
            metrics={financial.metrics}
            categories={financialCategoryTabs}
            allMetrics={financial.metrics}
            rawFields={rawFields}
            entries={financial.entries}
            onSelect={(m) => {
              setCreatingNew(false);
              setFulfillingRequirement(null);
              navigate(`/metrics/${m.id}`);
            }}
            onCreateNew={() => {
              setFulfillingRequirement(null);
              setCreatingNew(true);
            }}
          />
        ))}

      {undoOffer && companyId && (
        <RecordHistoryDialog
          open
          onOpenChange={(o) => !o && setUndoOffer(null)}
          companyId={companyId}
          recordId={undoOffer.recordId}
          label={undoOffer.label}
          numberFormat={companySettings.settings?.number_format ?? null}
          valueType={undoOffer.valueType}
          currency={undoOffer.currency}
          timezone={companySettings.settings?.timezone ?? null}
          canUndo={canEditValues}
          undoOnlyBy={isOwner ? undefined : currentUserId}
          memberName={memberName}
          affectedMetrics={calculatedUsing(undoOffer.inputKey)}
          onUndone={financial.refresh}
        />
      )}

      <MetricInfoSheet
        metric={pageMode === "data" ? openInfo : null}
        onClose={() => setOpenInfo(null)}
        history={infoHistory}
        numberFormat={companySettings.settings?.number_format ?? null}
        numberFormatLoading={companySettings.isLoading}
        onEdit={(m) => {
          setOpenInfo(null);
          navigate(`/metrics/${m.id}`);
        }}
        onOpenAssistant={onOpenAssistant}
        allMetrics={financial.metrics}
        rawFields={rawFields}
        companyId={companyId}
        entries={financial.entries}
        fundRequired={financial.fundRequired}
        canConnectSource={canConnectSource}
      />

      {pageMode === "manage" && (
        <MetricPropertyPanel
          metric={selectedMetric}
          creating={creatingNew}
          open={!!selectedMetric || creatingNew}
          isOwner={isOwner}
          companyId={companyId}
          allMetrics={financial.metrics}
          categories={financialCategoryTabs}
          inputKeySuggestions={inputKeySuggestions}
          defaultCategory={activeCat}
          rawFields={rawFields}
          fundRequired={financial.fundRequired}
          privacy={financial.privacy}
          onTogglePrivacy={financial.togglePrivacy}
          onClose={() => {
            setCreatingNew(false);
            setFulfillingRequirement(null);
            navigate("/metrics?tab=explorer");
          }}
          onSaved={(id) => {
            setCreatingNew(false);
            setFulfillingRequirement(null);
            financial.reload();
            onDataChanged();
            navigate(`/metrics/${id}`, { replace: true });
          }}
          onDeleted={() => {
            financial.reload();
            onDataChanged();
            navigate("/metrics?tab=explorer");
          }}
          fulfillsRequirementId={fulfillingRequirement?.requirement_id ?? null}
          prefill={
            fulfillingRequirement
              ? {
                  name: fulfillingRequirement.name,
                  unit: fulfillingRequirement.unit,
                  value_type: fulfillingRequirement.value_type,
                  description: fulfillingRequirement.description ?? "",
                  why_it_matters: fulfillingRequirement.why_it_matters ?? "",
                }
              : undefined
          }
        />
      )}
    </>
  );
}
