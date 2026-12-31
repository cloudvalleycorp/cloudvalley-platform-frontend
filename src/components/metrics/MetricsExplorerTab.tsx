import { useEffect, useMemo, useRef, useState } from "react";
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
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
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
import { useReadOnly } from "@/hooks/useReadOnly";
import { useAuth } from "@/contexts/AuthContext";
import { useOpenAssistant } from "@/contexts/AssistantContext";
import { cn } from "@/lib/utils";
import { MANUAL_FORM_PAUSED_MESSAGE } from "@/lib/financialData";
import { labelForCategory } from "@/lib/metricCategories";

type ViewMode = "annual" | "monthly";
const VIEW_KEY = "cv:metrics:view";
// Lista de pestañas con el alto de un control (36, y 44 en pantalla táctil), igual al selector de mes que tiene al lado.
// Estilo base de Tabs: la pestaña activa lleva --bg y texto --text (no un relleno de tinta como un botón primary).
const TAB_LIST_CLASS = "h-btn-md [@media(pointer:coarse)]:h-control-touch";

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
/** El aviso de filas rechazadas va arriba (abajo tapaba "Guardar cambios" y "Descartar" a 390 px), debajo del
 *  encabezado fijo, y no se cierra solo en 20 s: trae una instrucción que hay que leer completa (WCAG 2.2.1).
 *  Se cierra con un Button del sistema (no con el botón de sonner: 20 px y etiqueta en inglés). */
function showGridRejectionToast(message: string) {
  const id: string | number = toast.error(message, {
    position: "top-center",
    duration: 20000,
    style: { marginTop: "var(--app-header-h)" },
    action: (
      <Button type="button" variant="secondary" size="sm" onClick={() => toast.dismiss(id)}>
        Cerrar
      </Button>
    ),
  });
  return id;
}

export function MetricsExplorerTab({ companyId, isOwner, canConnectSource = false, metricId, navigate, rawFields, onDataChanged }: Props) {
  // El Asistente vive en el header (AppLayout). Este componente se dibuja bajo AppLayout, así que el contexto existe aquí;
  // en Metrics (por encima de AppLayout) el hook recibiría null y no haría nada.
  const openAssistant = useOpenAssistant();
  // D70: el dueño decide si los miembros corrigen valores. El servidor lo evalúa igual en cada corrección.
  const { user_id: currentUserId } = useAuth();
  const { permissions: memberPerms } = useMemberPermissions(companyId, !isOwner);
  const canEditValues = isOwner || memberPerms?.edit_values === true;
  const readOnly = useReadOnly();
  // Vista, categoría y período viven en la URL (?view=annual|monthly, ?category=, ?month=YYYY-MM, ?year=YYYY):
  // se puede compartir el enlace y recargar sin perder el lugar. Vista y categoría hacen push; mes y año, replace.
  // Sin ?view=, la última vista elegida (localStorage) es solo el valor por defecto.
  const storedView = (typeof window !== "undefined" && localStorage.getItem(VIEW_KEY)) as ViewMode | null;
  const [vistaParam, setVistaParam, { invalid: vistaInvalida }] = useUrlState<"annual" | "monthly">(
    "view",
    storedView === "monthly" ? "monthly" : "annual",
    { allowed: ["annual", "monthly"] },
  );
  const view: ViewMode = vistaParam === "monthly" ? "monthly" : "annual";
  const setView = (v: ViewMode) => setVistaParam(v);
  const [categoriaParam, setCategoriaParam] = useUrlState<string>("category", "revenue");
  const activeCat = categoriaParam;
  const setActiveCat = (c: string) => setCategoriaParam(c);
  const patchUrl = useUrlPatch();
  const [mesParam] = useUrlState<string>("month", "");
  const [anioParam] = useUrlState<string>("year", "");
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
  // Sin ?month= válido, el último mes cerrado: el mes en curso está incompleto. La fecha se lee al renderizar.
  const closedMonth = parsePeriodString(lastCompletePeriod());
  const mesValido = MES_RE.test(mesParam);
  const period = mesValido
    ? { month: Number(mesParam.slice(5)), year: Number(mesParam.slice(0, 4)) }
    : { month: closedMonth.m, year: closedMonth.y };
  const year = ANIO_RE.test(anioParam) ? Number(anioParam) : new Date().getFullYear();
  const setPeriod = (p: { month: number; year: number }) =>
    patchUrl({ month: `${p.year}-${String(p.month).padStart(2, "0")}` }, { replace: true });
  const setYear = (y: number) => patchUrl({ year: String(y) }, { replace: true });
  const [pageMode, setPageMode] = useState<PageMode>("data");
  const [creatingNew, setCreatingNew] = useState(false);
  const [openInfo, setOpenInfo] = useState<MetricDef | null>(null);
  const [fulfillingRequirement, setFulfillingRequirement] = useState<import("@/lib/metricRequirements").FundRequiredMetricRow | null>(null);

  const financialRange = useMemo(
    () => periodRange(view === "annual" ? { month: 12, year } : period, 24),
    [view, year, period]
  );
  const financial = useFinancialMetrics(companyId, financialRange);
  useUnauthorizedRedirect(financial.errorStatus);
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
    // Crear una métrica es del dueño: a un miembro un enlace con ?fulfill= no le abre el panel de creación.
    if (row && isOwner) {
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
      periodPatch = { month: periodParam, year: String(py) };
      void pm;
    }
    // La vista y la categoría se escriben en la misma actualización de la URL (no se pisan con la de abajo).
    const handoff: Record<string, string> = target ? { view: "monthly", category: target.category } : {};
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

  // record_id que el servidor informó en un value_exists, por métrica y mes: con él el siguiente Guardar corrige el valor
  // aunque list-records no responda (si no, la celda repetiría value_exists sin salida).
  const knownRecordIds = useRef<Record<string, string>>({});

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
    const idKey = (c: { metricId: string; year: number; month: number }) => `${c.metricId}|${c.year}-${c.month}`;
    // El id de la lista de valores; si no está (list-records falló), el que el servidor informó en un value_exists.
    const idFor = (c: { metricId: string; year: number; month: number }) => {
      const key = financial.inputKeyByMetricId[c.metricId];
      return (key ? financial.recordIds[toPeriodString(c.month, c.year)]?.[key] : undefined) ?? knownRecordIds.current[idKey(c)];
    };
    const labelOf = (c: { metricId: string; year: number; month: number }) =>
      `${financial.metrics.find((m) => m.id === c.metricId)?.name ?? "Un valor"} de ${periodLabel(toPeriodString(c.month, c.year))}`;
    // Un valor que ya existe se corrige o se elimina por su id (queda auditado); el resto se carga como valor nuevo.
    const toSave = nonNull.filter((c) => !idFor(c));
    const failedExisting: { metricId: string; month: number }[] = [];
    // Los errores de correcciones y eliminaciones se juntan en el aviso único, sin un toast por celda.
    const problems: { label: string; message: string; reason?: string }[] = [];
    let existingDone = 0;
    for (const c of nonNull.filter((c) => idFor(c))) {
      const key = financial.inputKeyByMetricId[c.metricId];
      const ok = await financial.correctValue(toPeriodString(c.month, c.year), key, c.value as number, {
        silent: true,
        skipRefresh: true,
        recordId: idFor(c),
        onError: (message) => problems.push({ label: labelOf(c), message }),
      });
      if (ok) {
        existingDone++;
        delete knownRecordIds.current[idKey(c)];
      } else failedExisting.push({ metricId: c.metricId, month: c.month });
    }
    for (const c of cleared) {
      if (!idFor(c)) continue; // sin valor cargado no hay nada para eliminar
      const key = financial.inputKeyByMetricId[c.metricId];
      const ok = await financial.removeValue(toPeriodString(c.month, c.year), key, {
        silent: true,
        skipRefresh: true,
        recordId: idFor(c),
        onError: (message) => problems.push({ label: labelOf(c), message }),
      });
      if (ok) {
        existingDone++;
        delete knownRecordIds.current[idKey(c)];
      } else failedExisting.push({ metricId: c.metricId, month: c.month });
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
    const rejectedNotes: { label: string; reason: string | undefined; message: string; recordId?: string }[] = [];
    let appliedAny = false;
    for (const { year: y, month: m, currency, values } of byPeriod.values()) {
      const { ok, rejected, rejectedDetails } = await financial.submitValuesDetailed(toPeriodString(m, y), values, "actual", currency);
      if (!ok) {
        anyFailed = true;
        for (const inputKey of Object.keys(values)) {
          const def = financial.metrics.find((d) => d.input_key === inputKey);
          if (def) failed.push({ metricId: def.id, month: m });
        }
        continue;
      }
      rejectedNotes.push(...(rejectedDetails ?? []));
      // Solo lo que el servidor aceptó se pinta y se cuenta; lo rechazado sigue pendiente en la grilla (AUD-241).
      for (const detail of rejectedDetails ?? []) {
        const rejectedDef = financial.metrics.find((d) => d.input_key === detail.inputKey);
        if (rejectedDef && detail.reason === "value_exists" && detail.recordId) knownRecordIds.current[idKey({ metricId: rejectedDef.id, year: y, month: m })] = detail.recordId;
      }
      for (const [inputKey, value] of Object.entries(values)) {
        const def = financial.metrics.find((d) => d.input_key === inputKey);
        if (!def) continue;
        if (rejected.includes(inputKey)) {
          failed.push({ metricId: def.id, month: m });
        } else {
          financial.applyLocalEntry(def.id, m, y, value);
          appliedAny = true;
        }
      }
    }
    // Relee los valores guardados para que los ids queden al día: la segunda edición de la misma celda va por la corrección.
    // Una sola recarga al final del lote, también tras correcciones y eliminaciones.
    if (appliedAny || existingDone > 0) await financial.refresh();
    // Un solo aviso con todo lo que no se guardó (rechazos, correcciones y eliminaciones); la celda queda marcada como pendiente.
    const savedCount = toSave.length - failed.length + existingDone;
    const allProblems = [...rejectedNotes, ...problems];
    if (allProblems.length > 0) {
      const hasExisting = allProblems.some((n) => n.reason === "value_exists");
      const hint = hasExisting ? " Los que ya tenían un valor siguen sin guardar: toca Guardar cambios para reemplazarlos o Descartar para dejar los que están." : "";
      const mixed = savedCount > 0 ? `${savedCount} guardado${savedCount === 1 ? "" : "s"}, ${allProblems.length} sin guardar` : null;
      if (allProblems.length === 1) showGridRejectionToast(mixed ? `${mixed}. ${allProblems[0].message}` : allProblems[0].message);
      else showGridRejectionToast(`${mixed ?? `No se guardaron ${allProblems.length} valores`}: ${allProblems.map((n) => n.label).join(", ")}.${hint}`);
    }
    if (!anyFailed && failedExisting.length === 0 && rejectedNotes.length === 0 && savedCount > 0) {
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

  // En pantalla angosta la pestaña activa puede quedar fuera de vista dentro del scroll horizontal: se lleva a la vista.
  const categoryTabsRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const active = categoryTabsRef.current?.querySelector<HTMLElement>('[data-state="active"]');
    active?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  }, [activeCat, financialCategoryTabs.length]);

  // Sin métricas ni privacidad confiables no se ofrece cargar ni crear nada: sería armar "sin métricas" y duplicar (AUD-166, AUD-170).
  if (financial.isError) {
    return financial.errorStatus === 401 ? null : <LoadError what="tus métricas" status={financial.errorStatus} onRetry={financial.retry} />;
  }

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div className="flex items-center gap-2 flex-wrap">
          {pageMode === "data" && view === "monthly" && <PeriodSelect period={period} onChange={setPeriod} />}
          {pageMode === "data" && (
            <Tabs value={view} onValueChange={(v) => setView(v as "annual" | "monthly")}>
              <TabsList className={TAB_LIST_CLASS}>
                <TabsTrigger value="annual" title="Vista anual" className="h-full gap-2 py-0">
                  <Table2 className={iconStyles.icon} aria-hidden="true" /> Anual
                </TabsTrigger>
                <TabsTrigger value="monthly" title="Vista mensual" className="h-full gap-2 py-0">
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
              <TabsList ref={categoryTabsRef} className={TAB_LIST_CLASS}>
                {financialCategoryTabs.map((c) => (
                  <TabsTrigger key={c.id} value={c.id} className="h-full shrink-0 gap-2 py-0">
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
                  recordsFailed={financial.recordsFailed}
                  onRetryRecords={financial.retry}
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
        // Editar la definición es del dueño (el servidor lo exige): al miembro no se le ofrece el botón.
        onEdit={
          isOwner
            ? (m) => {
                setOpenInfo(null);
                navigate(`/metrics/${m.id}`);
              }
            : undefined
        }
        onOpenAssistant={(id) => {
          // La ficha es modal: se cierra para que el Asistente quede usable y reciba el foco.
          setOpenInfo(null);
          openAssistant({ selectedMetricId: id });
        }}
        allMetrics={financial.metrics}
        rawFields={rawFields}
        companyId={companyId}
        entries={financial.entries}
        fundRequired={financial.fundRequired}
        canConnectSource={canConnectSource}
        // Cargar solo exige pertenecer a la startup (dueño o miembro); edit_values es para corregir y deshacer.
        canLoadValues={!readOnly.readOnly && !financial.notEnabled}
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
