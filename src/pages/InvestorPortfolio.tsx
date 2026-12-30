import { useUrlState } from "@/hooks/useUrlState";
import { originState } from "@/lib/navigation";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { NoMembershipScreen, NoMembershipBanner } from "@/components/NoMembershipScreen";
import { PageHeader } from "@/components/PageHeader";
import { Button, Card, InteractiveCard } from "@/components/ds";
import { EmptyState } from "@/components/EmptyState";
import { SkeletonSection } from "@/components/SkeletonSection";
import { NoStartupsEmpty } from "@/components/investor/NoStartupsEmpty";
import { LoadingState } from "@/components/LoadingState";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { CohortFilterSelect } from "@/components/investor/CohortFilterSelect";
import { useCohortFilter } from "@/hooks/useCohortFilter";
import { SegmentFilterSelect } from "@/components/investor/SegmentFilterSelect";
import { useQueryClient } from "@tanstack/react-query";
import { AddRoadmapTaskDialog } from "@/components/roadmap/AddRoadmapTaskDialog";
import { RangeSelect } from "@/components/investor/RangeSelect";
import { PortfolioMetricBarChart } from "@/components/investor/PortfolioMetricBarChart";
import { ComplianceStatusPill } from "@/components/investor/ComplianceStatusPill";
import { useMetricRequirements } from "@/hooks/useMetricRequirements";
import { useMetricRequirementCoverage } from "@/hooks/useMetricRequirementCoverage";
import { usePortfolioMetricsDashboard } from "@/hooks/usePortfolioMetricsDashboard";
import { LoadError } from "@/components/LoadError";
import { useUrlPatch } from "@/hooks/useUrlState";
import { useSegmentFilter } from "@/hooks/useSegmentFilter";
import {
  coverageSummary,
  formatRequirementValue,
  PERIODICITY_LABELS,
  type MetricRequirement,
  type MetricRequirementCoverage,
} from "@/lib/metricRequirements";
import type { RelativeRange, Segment } from "@/lib/portfolioIntelligence";
import { lastCompletePeriod, periodName } from "@/lib/variation";
import { buildPortfolioCsv } from "@/lib/portfolioCsv";
import { aggregateRowsForCompanies } from "@/lib/portfolioAggregates";
import { Building2, Check, Download, Plus, SlidersHorizontal } from "lucide-react";

type ViewMode = "list" | "compare";
type CompareMode = "snapshot" | "trend" | "average";
// company con logo opcional — solo el catálogo lo usa, Comparar/Trend lo
// ignoran (siguen recibiendo la misma forma {id,name}).
type PortfolioCompany = { id: string; name: string; logo_url?: string | null };

const PAGE_SIZE = 20;

export default function InvestorPortfolio() {
  const {
    user,
    loading,
    isOrgViewer,
    fund_id,
    portfolio_companies,
    email,
  } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [reopen, setReopen] = useState(false);

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  if (!isOrgViewer) return <WrongRoleScreen area="fund" />;

  if (!fund_id) {
    if (!dismissed || reopen) {
      return (
        <AppLayout>
          <NoMembershipScreen
            role="investor"
            email={email}
            onDismiss={() => {
              setDismissed(true);
              setReopen(false);
            }}
          />
        </AppLayout>
      );
    }
    return (
      <AppLayout>
        <div className="page-container">
          <NoMembershipBanner role="investor" onOpen={() => setReopen(true)} />
          <EmptyState
            icon={Building2}
            title="No hay portfolio para mostrar."
            description="Vas a ver aquí las startups de tu fondo apenas te unas a uno."
          />
        </div>
      </AppLayout>
    );
  }

  // Solo la lista viva (conexiones activas hoy). Antes, con la lista vacía se caía a los arreglos viejos del token y se rotulaba "Conectada"
  // a startups ya desconectadas.
  const companies: PortfolioCompany[] = portfolio_companies.map((c) => ({ id: c.company_id, name: c.name, logo_url: c.logo_url }));

  return <InvestorPortfolioContent companies={companies} />;
}

function InvestorPortfolioContent({ companies }: { companies: PortfolioCompany[] }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  // El toggle Lista/Comparar de antes ahora es navegación real del sidebar
  // (grupo colapsable "Portfolio" en AppSidebar.tsx, sub-ítems Catálogo/
  // Comparar apuntando a las mismas dos rutas por querystring) — no
  // escalaba como un switch inline perdido arriba a la derecha.
  const mode: ViewMode = searchParams.get("mode") === "compare" ? "compare" : "list";

  const queryClient = useQueryClient();
  const [addingRequirement, setAddingRequirement] = useState(false);
  const { requirements, isError: reqFailed, errorStatus: reqStatus, retry: retryReq } = useMetricRequirements();
  const mandatory = useMemo(() => requirements.filter((r) => r.mandatory), [requirements]);
  const { coverage } = useMetricRequirementCoverage();
  const coverageById = useMemo(() => {
    const map = new Map<string, MetricRequirementCoverage>();
    for (const c of coverage) map.set(c.requirement_id, c);
    return map;
  }, [coverage]);
  const { segments, segmentsFailed, retrySegments, selectedSegmentId, setSelectedSegmentId, filteredCompanies: segmentCompanies } = useSegmentFilter(companies);
  const cohort = useCohortFilter(segmentCompanies, true);
  const filteredCompanies = cohort.filtered;
  const patchUrl = useUrlPatch();
  const [search] = useUrlState<string>("q", "", { replace: true });
  // El contador refleja lo que se ve: segmento, cohorte y búsqueda (INV-55).
  const needle = search.trim().toLowerCase();
  const shownCount = needle ? filteredCompanies.filter((c) => c.name.toLowerCase().includes(needle)).length : filteredCompanies.length;

  return (
    <AppLayout>
      <div className="page-container space-y-6">
        <PageHeader
          title="Portfolio"
          subtitle={
            companies.length === 0
              ? "Las startups conectadas con sus métricas."
              : `${mode === "compare" ? "Compara tus startups métrica por métrica." : "Las startups conectadas con sus métricas."} ${shownCount} startup${shownCount === 1 ? "" : "s"}.`
          }
          action={
            companies.length === 0 ? undefined : (
            <div className="flex flex-wrap items-center gap-2">
              {cohort.available && <CohortFilterSelect cohorts={cohort.cohorts} value={cohort.selected} onChange={cohort.setSelected} />}
              <Button variant="ghost" asChild icon={<SlidersHorizontal aria-hidden="true" />}>
                <Link to="/requisitos">Requisitos</Link>
              </Button>
              {companies.length > 0 && (
                <Button onClick={() => setAddingRequirement(true)} icon={<Plus aria-hidden="true" />}>
                  Pedir una tarea
                </Button>
              )}
            </div>
            )
          }
        />

        {cohort.loadError && (
          <LoadError what="el filtro por batch" status={cohort.loadError.status} onRetry={cohort.loadError.retry} forbiddenHint="Si crees que es un error, pide acceso al dueño de tu fondo." className="p-4" />
        )}
        {companies.length === 0 ? (
          <NoStartupsEmpty icon={Building2} />
        ) : filteredCompanies.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="Ninguna startup coincide con estos filtros."
            action={{ label: "Quitar filtros", onClick: () => patchUrl({ segment: null, cohort: null }, { replace: true }) }}
          />
        ) : reqFailed ? (
          <LoadError what="los requisitos de tu fondo" status={reqStatus} onRetry={retryReq} forbiddenHint="Si crees que es un error, pide acceso al dueño de tu fondo." />
        ) : mandatory.length === 0 ? (
          <PortfolioWithoutRequirementsView
            companies={filteredCompanies}
            mode={mode}
            portfolioTotal={companies.length}
            segments={segments}
            segmentsFailed={segmentsFailed}
            retrySegments={retrySegments}
            selectedSegmentId={selectedSegmentId}
            onSegmentChange={setSelectedSegmentId}
            filtersActive={Boolean(selectedSegmentId) || Boolean(cohort.selected)}
            onClearFilters={() => patchUrl({ segment: null, cohort: null, q: null }, { replace: true })}
          />
        ) : mode === "list" ? (
          <PortfolioCatalogView
            companies={filteredCompanies}
            mandatory={mandatory}
            segments={segments}
            segmentsFailed={segmentsFailed}
            retrySegments={retrySegments}
            selectedSegmentId={selectedSegmentId}
            onSegmentChange={setSelectedSegmentId}
          />
        ) : (
          <PortfolioCompareView
            companies={filteredCompanies}
            mandatory={mandatory}
            coverageById={coverageById}
            portfolioTotal={companies.length}
            segments={segments}
            segmentsFailed={segmentsFailed}
            retrySegments={retrySegments}
            selectedSegmentId={selectedSegmentId}
            onSegmentChange={setSelectedSegmentId}
            filtersActive={Boolean(selectedSegmentId) || Boolean(cohort.selected)}
            cohortActive={Boolean(cohort.selected)}
            onClearFilters={() => patchUrl({ segment: null, cohort: null, q: null }, { replace: true })}
          />
        )}
      </div>

      <AddRoadmapTaskDialog
        open={addingRequirement}
        onOpenChange={setAddingRequirement}
        audience="fund"
        title="Pedir una tarea"
        description="Elige a qué startups se la pides. La ven en sus Tareas, con el nombre de tu fondo, y les avisamos por correo."
        onSaved={() => queryClient.invalidateQueries({ queryKey: ["portfolio-tasks"] })}
        companies={companies}
      />
    </AppLayout>
  );
}

// Sin requisitos obligatorios la barra de búsqueda y filtros sigue a la vista y la búsqueda (?q=) se aplica igual
// que con requisitos. En Comparar, con menos de 2 startups tras filtrar manda la salida de INV-18 debajo de la barra;
// el estado "sin requisitos" solo manda cuando hay 2 o más.
function PortfolioWithoutRequirementsView({
  companies,
  mode,
  portfolioTotal,
  segments,
  segmentsFailed,
  retrySegments,
  selectedSegmentId,
  onSegmentChange,
  filtersActive,
  onClearFilters,
}: {
  companies: PortfolioCompany[];
  mode: ViewMode;
  portfolioTotal: number;
  segments: Segment[];
  segmentsFailed: boolean;
  retrySegments: () => void;
  selectedSegmentId: string | undefined;
  onSegmentChange: (id: string | undefined) => void;
  filtersActive: boolean;
  onClearFilters: () => void;
}) {
  const [search, setSearch] = useUrlState<string>("q", "", { replace: true });
  const needle = search.trim().toLowerCase();
  const searched = useMemo(() => (needle ? companies.filter((c) => c.name.toLowerCase().includes(needle)) : companies), [companies, needle]);
  return (
    <div className="space-y-6">
      <DataTableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar startup…"
        filters={<SegmentFilterSelect failed={segmentsFailed} onRetry={retrySegments} segments={segments} value={selectedSegmentId} onChange={onSegmentChange} />}
      />
      {mode === "compare" && searched.length < 2 ? (
        <CompareNeedsTwo count={searched.length} portfolioTotal={portfolioTotal} filtered={filtersActive || needle !== ""} searching={needle !== ""} onClear={onClearFilters} />
      ) : searched.length === 0 ? (
        <EmptyState icon={Building2} title="Ninguna startup coincide con tu búsqueda." action={{ label: "Quitar filtros", onClick: onClearFilters }} />
      ) : (
        <PortfolioWithoutRequirements companies={searched} />
      )}
    </div>
  );
}

// Sin métricas obligatorias el fondo igual ve a sus empresas conectadas: el estado explica por qué no hay valores
// y qué hacer. Los valores aparecen cuando define un requisito (A-03).
export function PortfolioWithoutRequirements({ companies }: { companies: PortfolioCompany[] }) {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <div className="space-y-4">
      <EmptyState
        icon={SlidersHorizontal}
        title="Todavía no hay métricas obligatorias definidas."
        description="Abajo ves las startups conectadas. Define qué necesitas medir de tu portfolio y aquí vas a ver el valor y el estado de cada una."
        action={{ label: "Crear un requisito", onClick: () => navigate("/requisitos") }}
        bordered
      />
      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" aria-label="Startups conectadas">
        {companies.map((c) => (
          <li key={c.id}>
            <InteractiveCard asChild>
              <Link to={`/companies/${c.id}`} state={originState(location)}>
                <span className="flex items-center gap-3 min-w-0">
                  <Avatar className="h-8 w-8 shrink-0">
                    <AvatarImage src={c.logo_url ?? undefined} alt="" />
                    <AvatarFallback className="text-xs font-medium">{c.name.trim().slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="min-w-0">
                    <span className="block text-base font-medium truncate">{c.name}</span>
                    <span className="block text-xs text-text-secondary">Conectada. Sin métricas obligatorias para medir.</span>
                  </span>
                </span>
              </Link>
            </InteractiveCard>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Catálogo — reemplaza la tabla densa de antes (Fase 8 del rediseño
// investor): grid de cards con identidad visual (logo + nombre) en vez de
// filas de tabla, buscador y export CSV. Cada card muestra SOLO los
// requisitos que de verdad le aplican a esa empresa vía target_startup_ids
// — no todas las startups tienen las mismas métricas obligatorias, mostrar
// una lista fija para todas era el bug real que esto reemplaza.
function PortfolioCatalogView({
  companies,
  mandatory,
  segments,
  segmentsFailed,
  retrySegments,
  selectedSegmentId,
  onSegmentChange,
}: {
  companies: PortfolioCompany[];
  mandatory: MetricRequirement[];
  segments: Segment[];
  segmentsFailed: boolean;
  retrySegments: () => void;
  selectedSegmentId: string | undefined;
  onSegmentChange: (v: string | undefined) => void;
}) {
  const location = useLocation();
  const [search, setSearch] = useUrlState<string>("q", "", { replace: true });
  // F.4 (D96): el catálogo usa el ÚLTIMO MES COMPLETO. A principios de mes el mes en curso todavía no terminó y
  // marcaba "Sin reportar" a startups que sí reportaron. "Al día" es dato del último mes completo.
  const periodString = lastCompletePeriod();
  const { rows, loading, forbidden, failed, refetch } = usePortfolioMetricsDashboard(
    { period: periodString },
    { requirementIds: mandatory.map((r) => r.requirement_id) }
  );
  const rowByKey = useMemo(() => {
    const map = new Map<string, (typeof rows)[number]>();
    for (const row of rows) map.set(`${row.company_id}|${row.requirement_id}`, row);
    return map;
  }, [rows]);

  const visibleCompanies = useMemo(
    () => companies.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase())),
    [companies, search]
  );

  // Exporta TODAS las columnas mandatory (no las 3 capeadas de la card) —
  // es un dump para un deck/reporte a LPs, no la vista compacta de pantalla.
  // 100% client-side, los datos ya están en memoria, sin pedido a backend.
  const exportCsv = () => {
    const csv = buildPortfolioCsv(companies, mandatory, rowByKey, periodString);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `portfolio-${periodString}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (forbidden) {
    return (
      <EmptyState
        icon={Building2}
        title="No tienes acceso a las métricas de este fondo."
        description="Si crees que es un error, pide acceso al dueño de tu fondo."
      />
    );
  }
  // Un fallo del servidor no es "nadie reportó": se dice que no se pudo cargar, en vez de pintar "Sin reportar" en cada startup.
  if (failed) {
    return (
      <EmptyState
        icon={Building2}
        title="No pudimos cargar el catálogo."
        description="Tus datos siguen guardados. Inténtalo de nuevo en unos segundos."
        action={{ label: "Reintentar", onClick: () => void refetch() }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <DataTableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Buscar startup…"
        filters={<SegmentFilterSelect failed={segmentsFailed} onRetry={retrySegments} segments={segments} value={selectedSegmentId} onChange={onSegmentChange} />}
        actions={
          <Button size="sm" onClick={exportCsv} icon={<Download aria-hidden="true" />}>
            Exportar CSV
          </Button>
        }
      />

      <p className="text-xs text-text-secondary">
        Datos de {periodName(periodString, new Date().getFullYear())}, el último mes completo.
      </p>

      {loading ? (
        <LoadingState variant="centered" className="py-12" />
      ) : visibleCompanies.length === 0 ? (
        <EmptyState icon={Building2} title="Ninguna startup coincide con la búsqueda." action={{ label: "Limpiar búsqueda", onClick: () => setSearch("") }} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleCompanies.map((c) => {
            const applicable = mandatory.filter(
              (r) => !r.target_startup_ids || r.target_startup_ids.length === 0 || r.target_startup_ids.includes(c.id)
            );
            const shown = applicable.slice(0, 3);
            const extra = applicable.length - shown.length;
            return (
              <InteractiveCard key={c.id} asChild>
                <Link to={`/companies/${c.id}`} state={originState(location)}>
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar className="h-8 w-8 shrink-0">
                      <AvatarImage src={c.logo_url ?? undefined} alt="" />
                      <AvatarFallback className="text-xs font-medium">
                        {c.name.trim().slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-base font-medium truncate">{c.name}</span>
                  </div>
                  {applicable.length === 0 ? (
                    <p className="text-xs text-text-secondary">Sin requisitos asignados</p>
                  ) : (
                    <div className="flex flex-col gap-2 pt-3 border-t border-border">
                      {shown.map((r) => {
                        const row = rowByKey.get(`${c.id}|${r.requirement_id}`);
                        // Sin fila para este período no se sabe si la startup vinculó: no se pinta un estado inventado.
                        const status = row?.compliance_status[periodString];
                        const hidden = status === "hidden";
                        const value = hidden ? null : row?.values[periodString] ?? null;
                        return (
                          <div key={r.requirement_id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                            <span className="text-text-secondary truncate">{r.name}</span>
                            <div className="flex items-center gap-2 ml-auto">
                              {/* Sin valor: solo un guion. El motivo lo dice el chip, también al lector de pantalla. */}
                              <span className="tabular-nums" aria-hidden={value === null || undefined}>
                                {value === null ? "—" : formatRequirementValue(value, r)}
                              </span>
                              {row?.live && !hidden && <span className="text-text-secondary">en vivo</span>}
                              {status && <ComplianceStatusPill status={status} audience="fund" />}
                            </div>
                          </div>
                        );
                      })}
                      {extra > 0 && <span className="text-xs text-text-secondary font-medium">+{extra} más</span>}
                    </div>
                  )}
                </Link>
              </InteractiveCard>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Modo Comparar — Snapshot/Trend/Promedio como el mismo mecanismo (un
// toggle, no tres pantallas), sobre el rango relativo nuevo. Reemplaza lo
// que antes era /analiticas. Selección de empresas/métricas queda en "todas
// las obligatorias comparables" por ahora — el picker manual queda como
// mejora siguiente, no bloquea esta versión.
function PortfolioCompareView({
  companies,
  mandatory,
  coverageById,
  portfolioTotal,
  segments,
  segmentsFailed,
  retrySegments,
  selectedSegmentId,
  onSegmentChange,
  filtersActive,
  cohortActive,
  onClearFilters,
}: {
  companies: PortfolioCompany[];
  mandatory: MetricRequirement[];
  coverageById: Map<string, MetricRequirementCoverage>;
  /** Startups del portfolio sin filtros: la cobertura del servidor se calcula sobre todas, no sobre el segmento. */
  portfolioTotal: number;
  segments: Segment[];
  segmentsFailed: boolean;
  retrySegments: () => void;
  selectedSegmentId: string | undefined;
  onSegmentChange: (v: string | undefined) => void;
  /** Hay segmento o cohorte elegidos en la URL. */
  filtersActive: boolean;
  /** Hay un batch elegido: el servidor no lo conoce, así que promedios y cobertura se resuelven aquí (ADR-0059). */
  cohortActive: boolean;
  /** Limpia segmento, cohorte y búsqueda. */
  onClearFilters: () => void;
}) {
  const [range, setRange] = useState<RelativeRange>({ kind: "last_6_months" });
  const [compareMode, setCompareMode] = useState<CompareMode>("snapshot");
  // Vacío = ninguna deseleccionada = se grafican todas — evita tener que
  // resincronizar una lista de "incluidas" cada vez que cambia el catálogo
  // de requisitos obligatorios.
  const [excludedMetricIds, setExcludedMetricIds] = useState<Set<string>>(new Set());
  // La búsqueda vive en la URL (?q=) igual que en el catálogo, así el contador del encabezado la ve (INV-55).
  const [search, setSearch] = useUrlState<string>("q", "", { replace: true });
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Solo métricas numéricas se pueden graficar — value_type="text" no tiene
  // magnitud que comparar en un gráfico de barras.
  const chartable = useMemo(() => mandatory.filter((r) => r.value_type !== "text"), [mandatory]);
  const selectedMetrics = useMemo(
    () => chartable.filter((r) => !excludedMetricIds.has(r.requirement_id)),
    [chartable, excludedMetricIds]
  );
  const toggleMetric = (id: string) =>
    setExcludedMetricIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Buscador + paginación son 100% client-side (corte sobre lo que ya está
  // en memoria) — usePortfolioMetricsDashboard no soporta page/page_size en
  // su contrato hoy, así que la request siempre trae el portfolio (o
  // segmento) completo. Recién si un fondo real se acerca a cientos de
  // empresas vale la pena pedir paginación server-side, no antes.
  const searchedCompanies = useMemo(
    () => companies.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase())),
    [companies, search]
  );
  const pagedCompanies = useMemo(() => searchedCompanies.slice(0, visibleCount), [searchedCompanies, visibleCount]);
  const companyIds = useMemo(() => new Set(companies.map((c) => c.id)), [companies]);

  const navigate = useNavigate();
  const { rows, periods, portfolioAggregates, forbidden, rateLimited, loading, failed, refreshing, refetch } = usePortfolioMetricsDashboard(
    range.kind === "custom" ? { range: "custom", from: range.from ?? "", to: range.to ?? "" } : { range: range.kind },
    { requirementIds: selectedMetrics.map((r) => r.requirement_id), segmentId: selectedSegmentId }
  );
  // El mes en curso casi no tiene datos: Último período y Promedio leen el último mes COMPLETO del rango (igual que el Catálogo, D96 F.4).
  // Evolución sigue mostrando todo el rango.
  const completeLimit = lastCompletePeriod();
  const latestPeriod = periods.filter((p) => p <= completeLimit).at(-1) ?? periods.at(-1);

  const rowByKey = useMemo(() => {
    const map = new Map<string, (typeof rows)[number]>();
    for (const row of rows) map.set(`${row.company_id}|${row.requirement_id}`, row);
    return map;
  }, [rows]);

  if (chartable.length === 0) {
    return (
      <EmptyState
        icon={SlidersHorizontal}
        title="Ninguna métrica obligatoria es numérica todavía."
        description="Las métricas de tipo texto no se pueden graficar: crea una de tipo dinero, número o porcentaje."
      />
    );
  }
  if (rateLimited) {
    return (
      <EmptyState
        icon={Building2}
        title="Espera un momento."
        description="Hiciste muchas consultas seguidas. Vuelve a intentarlo en un minuto."
        action={{ label: "Volver al catálogo", onClick: () => navigate("/portfolio") }}
      />
    );
  }
  if (forbidden) {
    return (
      <EmptyState
        icon={Building2}
        title="No tienes acceso a la comparación de este fondo."
        description="Si crees que es un error, pide acceso al dueño de tu fondo."
        action={{ label: "Volver al catálogo", onClick: () => navigate("/portfolio") }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <DataTableToolbar
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setVisibleCount(PAGE_SIZE);
        }}
        searchPlaceholder="Buscar startup…"
        filters={<SegmentFilterSelect failed={segmentsFailed} onRetry={retrySegments} segments={segments} value={selectedSegmentId} onChange={onSegmentChange} />}
      />

      {searchedCompanies.length < 2 ? (
        <CompareNeedsTwo count={searchedCompanies.length} portfolioTotal={portfolioTotal} filtered={filtersActive || search.trim() !== ""} searching={search.trim() !== ""} onClear={onClearFilters} />
      ) : (
      <>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <RangeSelect value={range} onChange={setRange} />
        <ToggleGroup type="single" value={compareMode} onValueChange={(v) => v && setCompareMode(v as CompareMode)} className="justify-start">
          <ToggleGroupItem value="snapshot" size="sm" className="text-xs px-3">Último período</ToggleGroupItem>
          <ToggleGroupItem value="trend" size="sm" className="text-xs px-3">Evolución</ToggleGroupItem>
          <ToggleGroupItem value="average" size="sm" className="text-xs px-3">Promedio</ToggleGroupItem>
        </ToggleGroup>
      </div>

      {chartable.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {chartable.map((metric) => {
            const active = !excludedMetricIds.has(metric.requirement_id);
            return (
              <Button
                key={metric.requirement_id}
                size="sm"
                variant={active ? "secondary" : "ghost"}
                icon={active ? <Check aria-hidden="true" /> : undefined}
                onClick={() => toggleMetric(metric.requirement_id)}
                aria-pressed={active}
              >
                {metric.name}
              </Button>
            );
          })}
        </div>
      )}

      {refreshing && (
        <p className="text-sm text-text-secondary" aria-live="polite">
          Actualizando la comparación de {companies.length} startup{companies.length === 1 ? "" : "s"}…
        </p>
      )}
      {!loading && !failed && compareMode !== "trend" && latestPeriod && (
        <p className="text-xs text-text-secondary">
          Datos de {periodName(latestPeriod, new Date().getFullYear())}, el último mes completo del rango.
        </p>
      )}

      <div aria-busy={refreshing} className={refreshing ? "opacity-60 transition-opacity" : undefined}>
      {loading ? (
        <div className="space-y-3">
          <p className="text-sm text-text-secondary" aria-live="polite">
            Cargando la comparación de {companies.length} startup{companies.length === 1 ? "" : "s"}. Puede tardar unos segundos.
          </p>
          <SkeletonSection rows={Math.max(searchedCompanies.length, 3)} columns={2} label="Cargando la comparación del portfolio" />
        </div>
      ) : failed ? (
        <EmptyState
          icon={Building2}
          title="No pudimos cargar la comparación."
          description="Tus datos siguen guardados. Inténtalo de nuevo en unos segundos."
          action={{ label: "Reintentar", onClick: () => void refetch() }}
        />
      ) : selectedMetrics.length === 0 ? (
        <EmptyState
          icon={SlidersHorizontal}
          title="Deseleccionaste todas las métricas."
          description="Elige al menos una arriba para ver la comparación."
        />
      ) : compareMode === "trend" ? (
        <PortfolioTrendView metrics={selectedMetrics} companies={pagedCompanies} rowByKey={rowByKey} periods={periods} />
      ) : (
        <div className="space-y-6">
          {selectedMetrics.map((metric) => {
            // Con batch la cobertura "N/M al día" del servidor cuenta todo el portfolio: se oculta (ADR-0059).
            const cov = cohortActive ? undefined : coverageById.get(metric.requirement_id);
            const period = latestPeriod;
            const average = !period
              ? undefined
              : cohortActive
                ? aggregateRowsForCompanies(rows, metric.requirement_id, period, companyIds)?.avg
                : portfolioAggregates[metric.requirement_id]?.[period]?.avg;
            // AUD-426: una startup a la que no se le exige la métrica no entra en su gráfico (no es "sin dato").
            const targeted = pagedCompanies.filter((c) => !metric.target_startup_ids || metric.target_startup_ids.length === 0 || metric.target_startup_ids.includes(c.id));
            return (
              <Card key={metric.requirement_id}>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <h2 className="text-md font-medium text-text-secondary">{metric.name}</h2>
                  <p className="text-xs text-text-secondary tabular-nums">
                    {cohortActive ? null : cov ? coverageSummary(cov.ok_count, cov.target_count, portfolioTotal) : "Sin dato"}
                    {cohortActive ? null : " · "}
                    {PERIODICITY_LABELS[metric.periodicity]}
                    {compareMode === "average" && average !== undefined && ` · promedio del portfolio en ${periodName(period ?? "", new Date().getFullYear())}: ${formatRequirementValue(average, metric)}`}
                  </p>
                </div>
                {targeted.length === 0 ? (
                  <p className="text-base text-text-secondary">Esta métrica no se le exige a ninguna de las startups que ves ahora.</p>
                ) : (
                <PortfolioMetricBarChart
                  requirement={metric}
                  rows={targeted.map((c) => {
                    const row = rowByKey.get(`${c.id}|${metric.requirement_id}`);
                    // Sin fila no se conoce el estado: el gráfico solo distingue "hidden", el resto se rotula por el valor.
                    const status = (period ? row?.compliance_status[period] : undefined) ?? "unknown";
                    return {
                      name: c.name,
                      // S-D4: oculta por la startup: no se lee el valor.
                      value: period && status !== "hidden" ? row?.values[period] ?? null : null,
                      status,
                    };
                  })}
                />
                )}
              </Card>
            );
          })}
        </div>
      )}
      </div>

      {searchedCompanies.length > visibleCount && (
        <div className="flex justify-center">
          <Button size="sm" onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}>
            Cargar {Math.min(PAGE_SIZE, searchedCompanies.length - visibleCount)} más
          </Button>
        </div>
      )}
      </>
      )}
    </div>
  );
}

// Comparar necesita al menos 2 startups a la vista. Va debajo de la barra de búsqueda y filtros, nunca en su lugar,
// para que quien filtró de más pueda corregirlo sin salir de la pantalla (INV-18).
function CompareNeedsTwo({
  count,
  portfolioTotal,
  filtered,
  searching,
  onClear,
}: {
  count: number;
  portfolioTotal: number;
  filtered: boolean;
  searching: boolean;
  onClear: () => void;
}) {
  const navigate = useNavigate();
  if (!filtered) {
    return (
      <EmptyState
        icon={Building2}
        title="Para comparar necesitas al menos 2 startups conectadas."
        description={`Hoy tienes ${portfolioTotal}.`}
        action={{ label: "Ver catálogo", onClick: () => navigate("/portfolio") }}
      />
    );
  }
  if (count === 0 && searching) {
    return <EmptyState icon={Building2} title="Ninguna startup coincide con tu búsqueda." action={{ label: "Quitar filtros", onClick: onClear }} />;
  }
  return (
    <EmptyState
      icon={Building2}
      title="Para comparar necesitas al menos 2 startups."
      description={`Con estos filtros ${count === 1 ? "queda 1" : `quedan ${count}`}.`}
      action={{ label: "Quitar filtros", onClick: onClear }}
    />
  );
}

// Serie temporal simple, una empresa por línea — cobertura mínima de
// "Trend" (evolución histórica), sin selector de línea individual todavía.
function PortfolioTrendView({
  metrics,
  companies,
  rowByKey,
  periods,
}: {
  metrics: MetricRequirement[];
  companies: { id: string; name: string }[];
  rowByKey: Map<string, { values: Record<string, number | null>; compliance_status: Record<string, string> }>;
  periods: string[];
}) {
  const completeLimit = lastCompletePeriod();
  if (periods.length < 2) {
    return <EmptyState icon={SlidersHorizontal} title="No hay suficientes períodos en este rango." description="Elige un rango más amplio para ver la tendencia." />;
  }
  return (
    <div className="space-y-6">
      {metrics.map((metric) => (
        <Card key={metric.requirement_id} title={metric.name}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="text-text-secondary">
                  <th className="text-left align-top font-normal py-1 pr-3">Startup</th>
                  {periods.map((p) => (
                    <th key={p} className="text-right align-top font-normal py-1 px-2 whitespace-nowrap">
                      {periodName(p, new Date().getFullYear())}
                      {/* INV-33: el mes en curso todavía no cerró; se marca para no leerlo como un mes completo. */}
                      {p > completeLimit && <span className="block text-text-secondary">parcial</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {companies.map((c) => {
                  const row = rowByKey.get(`${c.id}|${metric.requirement_id}`);
                  return (
                    <tr key={c.id} className="border-t border-border">
                      <td className="py-2 pr-3 font-medium whitespace-nowrap">{c.name}</td>
                      {periods.map((p) => {
                        // S-D4: oculta por la startup: no se lee el valor.
                        const hidden = row?.compliance_status[p] === "hidden";
                        const v = hidden ? undefined : row?.values[p];
                        return (
                          <td key={p} className={`text-right py-2 px-2 ${hidden ? "text-text-secondary" : ""}`}>
                            {hidden ? "No visible" : formatRequirementValue(v ?? null, metric)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ))}
    </div>
  );
}
