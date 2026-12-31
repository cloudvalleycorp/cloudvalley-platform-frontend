import { aiCreditFailureFromBody, creditAudience } from "@/lib/aiCredits";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { useReadOnly } from "@/hooks/useReadOnly";
import { useMemo, useRef, useState } from "react";
import { AlertTriangle, BarChart3, Sparkles, Wand2, SlidersHorizontal } from "lucide-react";
import iconStyles from "@/styles/icon.module.css";
import { SectionCard } from "@/components/SectionCard";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { Badge, Button, CardMessage, Skeleton, SkeletonGroup } from "@/components/ds";
import { FundRequiredMetricsSection } from "@/components/metrics/FundRequiredMetricsSection";
import { MetricValueCard } from "@/components/metrics/MetricValueCard";
import { MissingInputsNotice } from "@/components/metrics/MissingInputsNotice";
import { MetricCoverageReviewDialog, type CoverageReviewItem } from "@/components/metrics/MetricCoverageReviewDialog";
import { KpiPickerDialog } from "@/components/metrics/KpiPickerDialog";
import { useEvaluatedMetrics } from "@/hooks/useEvaluatedMetrics";
import { useMetricHighlights } from "@/hooks/useMetricHighlights";
import { STANDARD_KEY_LABELS, STANDARD_KEY_ORDER, type FundRequiredMetricRow } from "@/lib/metricRequirements";
import { useDashboardKpis } from "@/hooks/useDashboardKpis";
import { DashboardKpiError, defaultDashboardKpiIds, kpiCurrencyNote, mergeKpiSeries, type KpiSaveOutcome } from "@/lib/dashboardKpis";
import { latestReading, periodMonthName, type MetricDef, type RawField, type InputsMap } from "@/lib/metrics";
import { formatMetricUnit } from "@/lib/formatAmount";
import { cn } from "@/lib/utils";
import { labelForCategory } from "@/lib/metricCategories";
import { applicableValue, notApplicable } from "@/lib/metricApplicability";
import { missingInputsFor } from "@/lib/metricInputs";
import { useCompanySettings } from "@/hooks/useCompanySettings";
import type { MetricClassWarning } from "@/lib/financialData";
import { EXPLAIN_METRIC_DISCREPANCY_URL, type ExplainMetricDiscrepancyResponse, visibleHighlights } from "@/lib/metricIntelligence";
import { toast } from "sonner";
import { PremiumLockedNotice } from "@/components/PremiumLockedNotice";
import { isPremiumLocked, SHEETS_VISIBLE } from "@/lib/features";
import { LIST_METRIC_SOURCE_COVERAGE_URL, type ListMetricSourceCoverageResponse, type NewStandardKpiRow } from "@/lib/metricSourceCoverage";
import { handleMembershipError } from "@/lib/membership";
import { periodKey, toPeriodString, parsePeriodString } from "@/lib/metricPeriod";
import { compareWithPrevious, lastCompletePeriod, variationLabel } from "@/lib/variation";
import { PeriodSelect } from "@/components/metrics/PeriodSelect";

type Props = {
  companyId: string | null;
  metrics: MetricDef[];
  warnings: MetricClassWarning[];
  fundRequired: FundRequiredMetricRow[];
  // is_public por métrica: false = oculta por privacidad (D96: gana sobre el vínculo con un requisito del fondo).
  privacy?: Record<string, boolean>;
  rawFields: RawField[];
  loading: boolean;
  onChanged: () => void;
  onGoToExplorer: (fulfillRequirementId?: string) => void;
  // entries[metric_id]["YYYY-M"] = valor cargado — para decir qué te falta cargar en una tarjeta sin datos.
  entries?: Record<string, Record<string, number>>;
  // "Cargar" en "Te falta cargar": lleva a la fila de esa métrica de carga en el Explorador.
  onGoToInput?: (metric: MetricDef) => void;
  // Deep-link directo a una métrica puntual (/metrics/:id) — antes cualquier
  // click en "info" de una card llevaba al Explorador genérico, sin la
  // métrica preseleccionada.
  onOpenMetric: (metricId: string) => void;
  // Moneda de cada valor cargado y meses con varias monedas (de list-records), como en el Dashboard.
  currencies?: Record<string, Record<string, string | null>>;
  valuesByCurrency?: Record<string, Record<string, Record<string, number>>>;
  // list-records no respondió bien: lo cargado es desconocido, no "sin dato".
  recordsFailed?: boolean;
  // Mes que se mira (?month=AAAA-MM). Los KPIs muestran el último dato hasta ese mes.
  period: { month: number; year: number };
  onPeriodChange: (period: { month: number; year: number }) => void;
};

// Mismo criterio de agrupación que financialCategoryTabs en
// MetricsExplorerTab.tsx (categoría con menor order_index primero) —
// duplicado acá porque este tab no comparte estado con el Explorador, solo
// se usa para el datalist de categoría del dialog de confirmación.
type CoverageErrorKind = "rate_limit" | "unavailable" | "generic" | "premium_locked" | "credits";
const COVERAGE_ERROR_MESSAGES: Record<CoverageErrorKind, string> = {
  rate_limit: "Se alcanzó el límite de uso de IA por ahora. Prueba de nuevo en un rato.",
  unavailable: "El servicio de IA no está disponible en este momento. Prueba de nuevo en unos minutos.",
  generic: "Puede ser un problema temporal del servicio. Prueba de nuevo en un rato.",
  // El aviso premium se muestra aparte (PremiumLockedNotice); este texto no se usa.
  premium_locked: "",
  credits: "",
};

// Ventana fija de lectura: los rangos 3/6/12 meses no cambiaban nada visible y se quitaron.
const RANGE_MONTHS = 6;

function currentValueOf(m: MetricDef, values: Record<string, Record<string, number>>): number | null {
  return latestReading(values[m.id] ?? {}).current;
}

// Diferencia entre el mínimo y el máximo del grupo en conflicto — mismo dato
// que ya evalúa el grid principal (useEvaluatedMetrics), sin un request más.
function diffPctLabel(group: MetricDef[], values: Record<string, Record<string, number>>): string | null {
  const nums = group.map((m) => currentValueOf(m, values)).filter((v): v is number => v != null);
  if (nums.length < 2) return null;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  if (min === 0) return null;
  const pct = ((max - min) / Math.abs(min)) * 100;
  return `${pct.toFixed(1)}% de diferencia`;
}

function lastNPeriodSpec(months: number, period: { month: number; year: number }) {
  const to = toPeriodString(period.month, period.year);
  const fromDate = new Date(period.year, period.month - 1 - (months - 1), 1);
  const from = toPeriodString(fromDate.getMonth() + 1, fromDate.getFullYear());
  return { period_from: from, period_to: to };
}

// Overview — capa ChartMogul-style de datos confiables: grilla de los 8 KPIs
// estándar (STANDARD_KEY_ORDER, el enum real que definió backend, no la
// lista aspiracional de 14 del spec original), requisitos de fondos, y
// Destacados real (list-metric-highlights, ver Notas generales del handoff
// de backend — no bloqueante por rate limit). Cada highlight trae `description`
// como string, lista para mostrar.
export function MetricsOverviewTab({ companyId, metrics, warnings, fundRequired, privacy, rawFields, loading, onChanged, onGoToExplorer, entries = {}, onGoToInput, onOpenMetric, currencies = {}, valuesByCurrency = {}, recordsFailed = false, period, onPeriodChange }: Props) {
  const auth = useOptionalAuth();
  const ro = useReadOnly();
  // Crear métricas y buscar mejoras los autoriza el servidor solo a quien administra la startup: al miembro no se le ofrece.
  const isMember = auth?.role === "user" && !auth.is_owner;
  const companySettings = useCompanySettings();
  const numberFormat = companySettings.settings?.number_format ?? null;
  const standardMetrics = useMemo(() => metrics.filter((m) => m.metric_class === "standard"), [metrics]);
  const byKey = useMemo(() => {
    const map = new Map<string, MetricDef[]>();
    for (const m of standardMetrics) {
      if (!m.standard_key) continue;
      const list = map.get(m.standard_key) ?? [];
      list.push(m);
      map.set(m.standard_key, list);
    }
    return map;
  }, [standardMetrics]);

  const categoryTabs = useMemo(() => {
    const minOrder = new Map<string, number>();
    for (const m of metrics) {
      const current = minOrder.get(m.category);
      if (current === undefined || m.order_index < current) minOrder.set(m.category, m.order_index);
    }
    return Array.from(minOrder.entries())
      .sort((a, b) => a[1] - b[1])
      .map(([id]) => ({ id, label: labelForCategory(id) }));
  }, [metrics]);

  // list-metric-source-coverage (entregado por backend 2026-09-02) — nunca
  // se dispara solo al cargar la pantalla (mismo principio que Destacados,
  // ver loadHighlights más abajo): es una llamada de IA con costo y rate
  // limit real (429), el founder la pide cuando quiere. 100% lectura,
  // re-disparable en cualquier momento — confirmar una propuesta puntual
  // pasa por MetricCoverageReviewDialog (upsert-metric-definition real).
  const [coverage, setCoverage] = useState<ListMetricSourceCoverageResponse | null>(null);
  const [loadingCoverage, setLoadingCoverage] = useState(false);
  const [coverageError, setCoverageError] = useState<CoverageErrorKind | null>(null);
  const [coverageCreditMessage, setCoverageCreditMessage] = useState<string | null>(null);
  const [reviewItem, setReviewItem] = useState<CoverageReviewItem | null>(null);

  const loadCoverage = async () => {
    if (!companyId) return;
    setLoadingCoverage(true);
    setCoverageError(null);
    try {
      const res = await fetch(`${LIST_METRIC_SOURCE_COVERAGE_URL}?company_id=${encodeURIComponent(companyId)}`, {
        credentials: "include",
      });
      if (res.status === 429) {
        setCoverageError("rate_limit");
        return;
      }
      if (res.status === 503) {
        setCoverageError("unavailable");
        return;
      }
      if (res.status === 403) {
        // 403 ai_feature_locked: la startup no tiene Premium. No es un error de permisos ni se reintenta.
        const body = await res.json().catch(() => null);
        if (isPremiumLocked(res.status, body)) {
          setCoverageError("premium_locked");
          return;
        }
        // D99: sin consultas de IA del mes (o cuenta sin tope cargado): mensaje del rol, sin reintento.
        const cf = aiCreditFailureFromBody(body, creditAudience(auth?.role, auth?.is_owner));
        if (cf) {
          setCoverageCreditMessage(cf.message);
          setCoverageError("credits");
          return;
        }
        toast.error("No autorizado");
        setCoverageError("generic");
        return;
      }
      if (!res.ok) {
        await handleMembershipError(res);
        setCoverageError("generic");
        return;
      }
      const data = (await res.json()) as ListMetricSourceCoverageResponse;
      setCoverage(data);
    } catch {
      setCoverageError("generic");
    } finally {
      setLoadingCoverage(false);
    }
  };

  const improvableMetrics = useMemo(
    () => coverage?.metrics.filter((m) => m.status === "proposal_connect" || m.status === "proposal_enrich") ?? [],
    [coverage]
  );
  const derivableByKey = useMemo(() => {
    const map = new Map<string, NewStandardKpiRow>();
    for (const k of coverage?.new_standard_kpis ?? []) map.set(k.standard_key, k);
    return map;
  }, [coverage]);

  // Tras confirmar, se saca la propuesta ya aplicada de la lista local en vez
  // de volver a llamar list-metric-source-coverage (evita gastar otra
  // corrida de IA solo para refrescar una lista que ya sabemos que cambió) —
  // onChanged() sí recarga las métricas reales (financial.reload), que es lo
  // que hace que la grilla de KPIs de arriba muestre el valor nuevo.
  const handleCoverageSaved = () => {
    onChanged();
    setCoverage((prev) => {
      if (!prev || !reviewItem) return prev;
      if (reviewItem.kind === "new_standard") {
        return { ...prev, new_standard_kpis: prev.new_standard_kpis.filter((k) => k.standard_key !== reviewItem.row.standard_key) };
      }
      return { ...prev, metrics: prev.metrics.filter((m) => m.metric_id !== reviewItem.row.metric_id) };
    });
  };

  // Misma preferencia que el Dashboard (backend, una por startup) — estándar
  // y propias, con el mismo picker (KpiPickerDialog). Antes este tab solo
  // dejaba prender/apagar los 8 KPIs estándar, sin poder elegir una métrica
  // propia como sí se podía desde el Dashboard: inconsistencia real
  // encontrada en vivo 2026-10-07, se unifica acá.
  const [kpiPickerOpen, setKpiPickerOpen] = useState(false);
  // El mensaje de error se desmonta al reintentar: el foco pasa a la tarjeta para no caer en <body>.
  const kpisCardRef = useRef<HTMLDivElement>(null);
  const defaultKpiIds = useMemo(() => defaultDashboardKpiIds(metrics), [metrics]);
  const { kpiIds, loading: kpisLoading, error: kpisError, isSaved: kpisSaved, retry: retryKpis, saving: kpisSaving, saveKpis } = useDashboardKpis(companyId, defaultKpiIds);
  const standardIdByKey = useMemo(
    () => new Map(metrics.filter((m) => m.metric_class === "standard" && m.standard_key).map((m) => [m.standard_key as string, m.id])),
    [metrics]
  );
  const standardIdsInOrder = useMemo(
    () => STANDARD_KEY_ORDER.map((k) => standardIdByKey.get(k)).filter((id): id is string => !!id),
    [standardIdByKey]
  );
  const visibleKpiOrder = useMemo(
    () => STANDARD_KEY_ORDER.filter((k) => { const id = standardIdByKey.get(k); return id !== undefined && kpiIds.includes(id); }),
    [standardIdByKey, kpiIds]
  );
  // Métricas propias elegidas (no estándar): se muestran después de la grilla
  // estándar, mismo orden que guarda orderKpiIds.
  const customKpiMetrics = useMemo(() => {
    const standardIds = new Set(standardIdsInOrder);
    const byId = new Map(metrics.map((m) => [m.id, m]));
    return kpiIds.filter((id) => !standardIds.has(id)).map((id) => byId.get(id)).filter((m): m is MetricDef => m !== undefined);
  }, [kpiIds, standardIdsInOrder, metrics]);

  const handleSaveKpis = async (ids: string[]): Promise<KpiSaveOutcome> => {
    try {
      await saveKpis(ids);
      return { ok: true };
    } catch (err) {
      const invalidIds = err instanceof DashboardKpiError ? err.invalidMetricIds : [];
      if (invalidIds.length > 0) onChanged();
      const message =
        err instanceof DashboardKpiError ? err.message : "No pudimos guardar la selección. Revisa tu conexión y prueba de nuevo.";
      return { ok: false, message, invalidIds };
    }
  };

  const rangeMonths = RANGE_MONTHS;
  const periodSpec = useMemo(() => lastNPeriodSpec(RANGE_MONTHS, period), [period]);
  // Todas las estándar (para detectar conflictos aunque no estén elegidas
  // como KPI) + las propias elegidas puntualmente como KPI.
  const metricIds = useMemo(
    () => [...standardMetrics.map((m) => m.id), ...customKpiMetrics.map((m) => m.id)],
    [standardMetrics, customKpiMetrics]
  );
  const { values: evaluatedValues, loading: loadingValues } = useEvaluatedMetrics(companyId, metricIds, periodSpec);
  // evaluate-metrics solo devuelve las calculadas: las de carga salen de los registros, igual que en el Dashboard.
  const values = useMemo(
    () => mergeKpiSeries(metricIds, metrics, evaluatedValues, entries, periodSpec.period_to, periodSpec.period_to),
    [metricIds, metrics, evaluatedValues, entries, periodSpec]
  );
  // Datos de carga que ya tiene algún período del rango elegido (por input_key): lo que no está, "te falta cargar".
  const loadedInputs = useMemo<InputsMap>(() => {
    const keys = new Set<string>();
    for (let i = 0; i < rangeMonths; i++) {
      const d = new Date(period.year, period.month - 1 - i, 1);
      keys.add(periodKey(d.getMonth() + 1, d.getFullYear()));
    }
    const out: InputsMap = {};
    for (const m of metrics) {
      if (m.metric_type !== "input" || !m.input_key) continue;
      const series = entries[m.id] ?? {};
      if (Object.keys(series).some((k) => keys.has(k))) out[m.input_key] = 1;
    }
    return out;
  }, [metrics, entries, period, rangeMonths]);

  const { highlights, loading: loadingHighlights, error: highlightsError, load: loadHighlights } = useMetricHighlights(companyId);

  const [discrepancy, setDiscrepancy] = useState<Record<string, ExplainMetricDiscrepancyResponse | "loading" | "error">>({});
  const explainDiscrepancy = async (standardKey: string) => {
    if (!companyId) return;
    setDiscrepancy((prev) => ({ ...prev, [standardKey]: "loading" }));
    try {
      const res = await fetch(
        `${EXPLAIN_METRIC_DISCREPANCY_URL}?company_id=${encodeURIComponent(companyId)}&standard_key=${encodeURIComponent(standardKey)}`,
        { credentials: "include" }
      );
      if (!res.ok) {
        setDiscrepancy((prev) => ({ ...prev, [standardKey]: "error" }));
        return;
      }
      const data = (await res.json()) as ExplainMetricDiscrepancyResponse;
      setDiscrepancy((prev) => ({ ...prev, [standardKey]: data }));
    } catch {
      setDiscrepancy((prev) => ({ ...prev, [standardKey]: "error" }));
    }
  };

  // Tarjeta de una sola métrica — compartida entre el caso estándar sin
  // conflicto (una sola métrica para esa standard_key) y las métricas propias
  // elegidas como KPI, que no tienen clave ni lógica de conflicto.
  const missingNotice = (m: MetricDef) => {
    const needed = missingInputsFor(m, metrics, loadedInputs);
    if (needed.length === 0) return "Sin dato en este período.";
    return <MissingInputsNotice names={needed.map((d) => d.name)} onLoad={onGoToInput ? () => onGoToInput(needed[0]) : undefined} />;
  };

  const metricCard = (m: MetricDef, label: string) => {
    const series = values[m.id] ?? {};
    const periods = Object.keys(series).sort();
    const { period: readingPeriod, current, stale } = latestReading(series);
    const isInput = m.metric_type === "input";
    const note = kpiCurrencyNote(m, readingPeriod, periodSpec.period_to, currencies, valuesByCurrency);
    if (isInput && recordsFailed) {
      return (
        <MetricValueCard
          key={m.id}
          name={label}
          unit={m.unit}
          onInfo={() => onOpenMetric(m.id)}
          current={null}
          compact
          missing={[]}
          error="No pudimos leer lo que cargaste. Prueba de nuevo en unos segundos."
          change={null}
          sparkData={[]}
        />
      );
    }
    if (note?.kind === "multi") {
      // Varias monedas en un mes más reciente: no se elige una ni se suman.
      return (
        <MetricValueCard
          key={m.id}
          name={label}
          unit={m.unit}
          onInfo={() => onOpenMetric(m.id)}
          current={null}
          compact
          missing={["monedas"]}
          missingMessage={`Monedas distintas en ${periodMonthName(note.period)}. Revísalo en Valores.`}
          change={null}
          sparkData={[]}
        />
      );
    }
    // Con otra moneda o sin moneda el cambio contra el mes anterior no es comparable.
    const comparable = !note;
    // Otra moneda: la cifra va sin "$" y la tarjeta dice en qué moneda se cargó.
    const cardUnit = note?.kind === "other" ? null : m.unit;
    const currencyNote = note?.kind === "other" ? `Cargado en ${note.code}` : null;
    const loadingCard = loadingValues && !isInput;
    const isNotApplicable = notApplicable(m, current);
    // F.4 (D96), misma regla que el Dashboard: contra el mes calendario anterior y, sin él, contra el último anterior con dato, nombrado.
    const comparison =
      comparable && !isNotApplicable && readingPeriod
        ? compareWithPrevious(Object.fromEntries(Object.entries(series).map(([p, v]) => [p, applicableValue(m, v)])), readingPeriod)
        : { change: null, comparedPeriod: null, label: null };
    const change = comparison.change;
    const noComparisonNote =
      !comparable || isNotApplicable || current == null
        ? null
        : comparison.comparedPeriod
          ? `Sin variación: en ${variationLabel(comparison.comparedPeriod, readingPeriod as string).replace(/^vs\. /, "")} el valor fue 0`
          : "Sin un mes anterior para comparar";
    const sparkData = periods.map((p) => ({ v: applicableValue(m, series[p]) }));
    const staleNote = [stale && readingPeriod ? `Dato de ${periodMonthName(readingPeriod)}` : null, currencyNote].filter(Boolean).join(". ") || undefined;
    return (
      <MetricValueCard
        key={m.id}
        name={label}
        unit={cardUnit}
        withoutCurrency={note?.kind === "none"}
        subtitle={staleNote}
        numberFormat={numberFormat}
        numberFormatLoading={companySettings.isLoading}
        onInfo={() => onOpenMetric(m.id)}
        current={isNotApplicable ? null : current}
        notApplicable={!loadingCard && isNotApplicable}
        compact
        missing={loadingCard ? ["cargando"] : current == null ? ["sin datos"] : []}
        missingMessage={loadingCard ? "Cargando…" : missingNotice(m)}
        change={change}
        changeLabel={comparison.label}
        noComparisonNote={loadingCard ? null : noComparisonNote}
        sparkData={sparkData}
      />
    );
  };

  // Un solo botón busca mejoras y destacados del período.
  const searchImprovements = () => {
    // La propuesta de conectar métricas a una planilla no existe con planillas ocultas (ADR-0072, D170).
    if (SHEETS_VISIBLE) void loadCoverage();
    void loadHighlights();
  };
  const shownHighlights = highlights ? visibleHighlights(highlights) : [];

  if (loading) return <LoadingState variant="centered" className="py-12" />;

  const noKpisShown = visibleKpiOrder.length === 0 && customKpiMetrics.length === 0;
  // Tarjetas de una sola métrica sin valor en el período: se dicen una vez, con un solo botón (no en cada tarjeta).
  const singleKpis = [...visibleKpiOrder.map((k) => byKey.get(k)).filter((g): g is MetricDef[] => g?.length === 1).map((g) => g[0]), ...customKpiMetrics];
  const kpiCardsWithoutData = singleKpis.filter((mm) => currentValueOf(mm, values) == null).length;

  // Requisitos de los fondos: abajo de los KPIs, y arriba solo si hay alguno sin vincular (pide una acción).
  const hasUnlinkedRequirement = fundRequired.some((r) => !r.linked_own_metric_id && r.compliance_status !== "not_applicable");
  const requirements = (
    <FundRequiredMetricsSection
      rows={fundRequired}
      ownMetrics={metrics}
      privacy={privacy}
      onChanged={onChanged}
      canCreate={!isMember}
      onCreateNew={(row) => onGoToExplorer(row.requirement_id)}
    />
  );

  // Sin ningún valor cargado no hay KPIs ni mejoras que mostrar: el vacío manda primero a cargar métricas.
  const hasAnyValue = Object.values(entries).some((byPeriod) => Object.keys(byPeriod).length > 0);
  const now = new Date();
  const closedMonth = parsePeriodString(lastCompletePeriod(now));
  // El mes por defecto es el último cerrado; el mes en curso también cuenta como "el mes actual" para el vacío inicial.
  const isCurrentMonth =
    (period.month === now.getMonth() + 1 && period.year === now.getFullYear()) ||
    (period.month === closedMonth.m && period.year === closedMonth.y);
  // Mirando un mes pasado sin datos no se pide "primero carga": las tarjetas dicen "sin dato" con el selector a mano.
  // Si falló la lectura de lo cargado, "sin datos" sería falso: se avisa del fallo y se deja reintentar.
  if (!hasAnyValue && recordsFailed) {
    return (
      <CardMessage tone="error" onRetry={onChanged}>
        No pudimos leer lo que cargaste. Prueba de nuevo en unos segundos.
      </CardMessage>
    );
  }
  if (!hasAnyValue && !hasUnlinkedRequirement && isCurrentMonth) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Primero carga tus métricas."
        description="Aquí verás tus KPIs y su tendencia. Con un mes de datos ya sabes cómo va tu startup."
        action={{ label: "Cargar mis métricas", onClick: () => onGoToExplorer() }}
      />
    );
  }

  return (
    <div className="space-y-8">
      {hasUnlinkedRequirement && requirements}

      <div ref={kpisCardRef} tabIndex={-1} aria-label="KPIs principales" role="group" className="outline-none">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-md font-medium text-text-secondary">KPIs principales</h2>
          {!noKpisShown || kpisError || kpisLoading ? (
            <div className="flex items-center gap-2 flex-wrap">
              <PeriodSelect period={period} onChange={onPeriodChange} />
              <Button variant="secondary" {...ro.writeProps} disabled={kpisError || kpisLoading || ro.readOnly} onClick={() => setKpiPickerOpen(true)}>
                <SlidersHorizontal className={iconStyles.icon} aria-hidden="true" />
                Elegir KPIs
              </Button>
            </div>
          ) : null}
        </div>
        {ro.readOnly && !noKpisShown && <p className="text-sm text-text-secondary">{ro.explanation}</p>}
        {!noKpisShown && !kpisSaved && !kpisLoading && !kpisError && !loadingValues && !ro.readOnly && (
          <p className="text-base text-text-secondary">Son las cifras estándar de tu startup. Para elegir otras, usa el botón Elegir KPIs.</p>
        )}
        {noKpisShown &&
          (kpisError ? (
            <CardMessage
              tone="error"
              onRetry={() => {
                retryKpis();
                kpisCardRef.current?.focus();
              }}
            >
              No pudimos cargar tus KPIs.
            </CardMessage>
          ) : kpisLoading ? (
            <LoadingState variant="inline" label="Cargando tus KPIs…" />
          ) : metrics.length === 0 ? (
            <EmptyState
              bordered={false}
              icon={BarChart3}
              title="Aquí verás tus KPIs principales"
              description={
                isMember
                  ? "Te muestran de un vistazo cómo va tu startup. Aparecen cuando quien administra tu startup agregue métricas."
                  : "Te muestran de un vistazo cómo va tu startup. Para elegirlos, primero agrega una métrica."
              }
              action={isMember ? undefined : { label: "Ver mis métricas", onClick: () => onGoToExplorer() }}
            />
          ) : (
            <>
            <EmptyState
              bordered={false}
              icon={BarChart3}
              title={kpisSaved ? "Las cifras que elegiste ya no están disponibles." : "Todavía no has elegido KPIs para esta startup."}
              description={kpisSaved ? undefined : "Elige hasta 12 cifras para ver de un vistazo cómo va tu startup."}
              action={{ label: "Elegir KPIs", onClick: () => setKpiPickerOpen(true), disabled: ro.readOnly }}
            />
            {ro.explanation && <p className="text-center text-sm text-text-secondary">{ro.explanation}</p>}
            </>
          ))}
        {!noKpisShown && loadingValues && <LoadingState variant="inline" label="Cargando tus KPIs…" />}
        {/* Un solo anuncio por grilla mientras carga el formato (ADR-0069); las tarjetas no anuncian. */}
        {!noKpisShown && !loadingValues && companySettings.isLoading && (
          <SkeletonGroup label="Cargando los valores de tus KPIs" className="sr-only">
            {null}
          </SkeletonGroup>
        )}
        <div className={loadingValues ? "hidden" : "grid sm:grid-cols-2 lg:grid-cols-4 gap-4 empty:hidden"}>
          {visibleKpiOrder.map((key) => {
            const group = byKey.get(key) ?? [];
            if (group.length === 0) {
              const derivable = derivableByKey.get(key);
              // "derivable" con proposal: la IA ya encontró cómo calcularlo
              // con lo que el founder conectó — se ofrece confirmar en vez
              // de mandarlo al Explorador a armar la query a mano. "missing"
              // con motivo real: se muestra en vez del texto genérico "Todavía
              // no la trackeás" (nunca se inventa qué falta si no vino del
              // backend). Sin buscar coverage todavía (derivable undefined),
              // sigue el fallback de siempre — el founder decide cuándo pedir
              // esta capa de IA, ver botón "Buscar mejoras" más abajo.
              if (derivable?.status === "derivable" && derivable.proposal) {
                return (
                  <div key={key} className="border border-dashed border-border-strong bg-pill-bg rounded-card p-5 flex flex-col items-start justify-between min-h-tile">
                    <div className="flex items-center gap-2">
                      <Sparkles className={cn(iconStyles.icon, "text-text")} aria-hidden="true" />
                      <h3 className="text-base font-medium">{STANDARD_KEY_LABELS[key]}</h3>
                    </div>
                    <div>
                      <p className="text-xs text-text-secondary mb-2">Lo podemos calcular con lo que ya has conectado.</p>
                      {derivable.proposal.low_confidence && (
                        <Badge variant="warning" className="mb-2">
                          Confianza baja
                        </Badge>
                      )}
                      <Button variant="secondary" size="sm" onClick={() => setReviewItem({ kind: "new_standard", row: derivable })}>
                        Revisar y confirmar
                      </Button>
                    </div>
                  </div>
                );
              }
              return (
                <div key={key} className="border border-dashed border-border rounded-card p-5 flex flex-col items-start justify-between min-h-tile">
                  <h3 className="text-base font-medium text-text-secondary">{STANDARD_KEY_LABELS[key]}</h3>
                  <div>
                    <p className="text-xs text-text-secondary mb-2">
                      {derivable?.status === "missing" && derivable.missing_data_description
                        ? derivable.missing_data_description
                        : "Todavía no la sigues."}
                    </p>
                    <Button variant="secondary" size="sm" onClick={() => onGoToExplorer()}>
                      Crear métrica
                    </Button>
                  </div>
                </div>
              );
            }
            if (group.length > 1) {
              const warning = warnings.find((w) => w.standard_key === key);
              const result = discrepancy[key];
              return (
                <div key={key} className="border border-warning-border bg-warning-subtle rounded-card p-5 sm:col-span-2">
                  <div className="flex items-center gap-2 mb-2">
                    <AlertTriangle className={cn(iconStyles.icon, "text-text-secondary")} aria-hidden="true" />
                    <h3 className="text-base font-medium">{STANDARD_KEY_LABELS[key]}: {group.length} métricas en conflicto</h3>
                  </div>
                  <div className="space-y-1 mb-3">
                    {group.map((m) => {
                      const gCurrent = currentValueOf(m, values);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onOpenMetric(m.id)}
                          className="flex items-center justify-between gap-3 w-full text-left hover:underline underline-offset-2"
                        >
                          <span className="text-xs text-text-secondary">
                            {m.name}
                          </span>
                          <span className="text-xs font-medium shrink-0">
                            {gCurrent == null ? (
                              "Sin dato"
                            ) : companySettings.isLoading ? (
                              // Sin label: va dentro de un button y el anuncio lo hace la grilla (SkeletonGroup).
                              <Skeleton size="xs" width="xs" />
                            ) : (
                              formatMetricUnit(gCurrent, m.unit, numberFormat, true)
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {!result && (
                    <Button variant="secondary" size="sm" onClick={() => explainDiscrepancy(key)}>
                      ¿Por qué difieren?{diffPctLabel(group, values) ? ` (${diffPctLabel(group, values)})` : ""}
                    </Button>
                  )}
                  <div aria-live="polite">
                    {result === "loading" && <p className="text-xs text-text-secondary">Investigando…</p>}
                    {result === "error" && <p className="text-xs text-text-secondary">No se pudo investigar la diferencia ahora.</p>}
                    {result && result !== "loading" && result !== "error" && (
                      <div className="text-xs text-text-secondary space-y-1">
                        {result.structural_diff.length === 0 ? (
                          <p>Calculan exactamente lo mismo. La diferencia no se explica por su definición.</p>
                        ) : (
                          result.structural_diff.map((d, i) => <p key={i}>• {d}</p>)
                        )}
                        {result.explanation && <p className="italic mt-1">{result.explanation}</p>}
                      </div>
                    )}
                  </div>
                  {warning?.suggested_source_roles && Object.keys(warning.suggested_source_roles).length > 0 && (
                    <p className="text-xs text-text-secondary mt-2">
                      IA sugiere un rol de fuente. Asígnalo desde Valores para elegir cuál mostrar aquí.
                    </p>
                  )}
                </div>
              );
            }
            return metricCard(group[0], group[0].name);
          })}
          {customKpiMetrics.map((m) => metricCard(m, m.name))}
        </div>
        {!noKpisShown && !loadingValues && kpiCardsWithoutData > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-base text-text-secondary">
              {kpiCardsWithoutData === 1 ? "1 KPI no tiene dato en este período." : `${kpiCardsWithoutData} KPIs no tienen dato en este período.`} Su valor aparece cuando cargues los datos que usa.
            </p>
            <Button variant="secondary" size="sm" {...ro.writeProps} onClick={() => onGoToExplorer()}>
              Cargar valores
            </Button>
          </div>
        )}
      </div>
      </div>

      {!hasUnlinkedRequirement && requirements}

      <KpiPickerDialog
        open={kpiPickerOpen}
        onOpenChange={setKpiPickerOpen}
        metrics={metrics}
        selectedIds={kpiIds}
        defaultIds={defaultKpiIds}
        saving={kpisSaving}
        onSave={handleSaveKpis}
      />

      <SectionCard
        title="Qué podemos mejorar"
        description={
          isMember
            ? "Aquí aparecen las mejoras y los cambios más grandes del período. La búsqueda la hace quien administra tu startup."
            : "Aquí verás qué mejorar y qué cambió más en el período, para decidir dónde poner atención."
        }
        action={
          !isMember && !loadingCoverage && !loadingHighlights && coverageError !== "premium_locked" ? (
            <Button variant="secondary" size="sm" onClick={searchImprovements}>
              <Wand2 className={iconStyles.icon} aria-hidden="true" /> {coverage || highlights ? "Volver a buscar" : "Buscar mejoras"}
            </Button>
          ) : undefined
        }
      >
        <div aria-live="polite">
          {(loadingCoverage || loadingHighlights) && (
            <p className="text-base text-text-secondary">Revisando tus métricas y los cambios del período…</p>
          )}
          {!loadingCoverage && coverageError === "premium_locked" && <PremiumLockedNotice />}
          {!loadingCoverage && !loadingHighlights && coverageError !== "premium_locked" && (coverageError || highlightsError) && (
            <EmptyState
              bordered={false}
              icon={Wand2}
              title="No pudimos buscar mejoras ahora."
              description={coverageError === "credits" ? coverageCreditMessage ?? "" : coverageError ? COVERAGE_ERROR_MESSAGES[coverageError] : "Puede ser un problema temporal del servicio. Prueba de nuevo en un rato."}
              action={{ label: "Reintentar", onClick: searchImprovements }}
            />
          )}
          {!loadingCoverage && !loadingHighlights && !coverageError && !highlightsError && (coverage || highlights) && (
            <div className="space-y-4">
              {improvableMetrics.length === 0 && shownHighlights.length === 0 && (
                <p className="text-base text-text-secondary">
                  No encontramos mejoras ni cambios destacados en este período. Vuelve a buscar cuando cargues más valores.
                </p>
              )}
              {improvableMetrics.length > 0 && (
                <div className="space-y-3">
                  {improvableMetrics.map((m) => (
                    <div key={m.metric_id} className="border border-border rounded-btn p-3 flex items-center justify-between gap-3 flex-wrap">
                      <div>
                        <p className="text-base font-medium">{m.name}</p>
                        <p className="text-xs text-text-secondary mt-1">
                          {m.status === "proposal_connect"
                            ? "Se carga a mano. La podemos calcular sola con lo que ya has conectado."
                            : "Ya se calcula sola. Hay una fuente nueva conectada para sumarle."}
                        </p>
                        {m.proposal?.low_confidence && (
                          <Badge variant="warning" className="mt-2">
                            Confianza baja
                          </Badge>
                        )}
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                       
                        onClick={() => setReviewItem({ kind: m.status === "proposal_connect" ? "connect" : "enrich", row: m })}
                      >
                        Revisar y confirmar
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              {shownHighlights.length > 0 && (
                <div className="space-y-3">
                  {shownHighlights.map((h) => (
                    <div key={h.metric_id + h.title} className="border border-border rounded-btn p-3">
                      <p className="text-base font-medium">{h.title}</p>
                      <p className="text-xs text-text-secondary mt-1">{h.description}</p>
                    </div>
                  ))}
                </div>
              )}
              {coverage && coverage.truncated_metric_ids.length > 0 && (
                <p className="text-xs text-text-secondary">
                  Todavía no revisamos {coverage.truncated_metric_ids.length} métrica{coverage.truncated_metric_ids.length === 1 ? "" : "s"} más.
                  Vuelve a buscar en un rato para cubrirlas.
                </p>
              )}
            </div>
          )}
        </div>
      </SectionCard>

      <MetricCoverageReviewDialog
        item={reviewItem}
        onOpenChange={(o) => !o && setReviewItem(null)}
        companyId={companyId}
        allMetrics={metrics}
        rawFields={rawFields}
        categories={categoryTabs}
        defaultCategory={categoryTabs[0]?.id ?? "revenue"}
        onSaved={handleCoverageSaved}
      />
    </div>
  );
}
