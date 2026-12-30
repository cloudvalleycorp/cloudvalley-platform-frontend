import { useMemo, useState, type ReactNode } from "react";
import { originState } from "@/lib/navigation";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { NoStartupsEmpty } from "@/components/investor/NoStartupsEmpty";
import { useAuth } from "@/contexts/AuthContext";
import { FundOnboardingRow } from "@/components/onboarding/FundOnboardingRow";
import { FundOnboardingGate, FundOnboardingRedirect } from "@/components/onboarding/FundOnboardingRedirect";
import { MemberWelcomeCard } from "@/components/onboarding/MemberWelcomeCard";
import { AppLayout } from "@/components/AppLayout";
import { NoMembershipScreen, NoMembershipBanner } from "@/components/NoMembershipScreen";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { LoadingState } from "@/components/LoadingState";
import { ActionLink, Badge, Button, Card, CardRow, CardRows, SkeletonGroup, StatTile } from "@/components/ds";
import { useMetricRequirements } from "@/hooks/useMetricRequirements";
import { usePortfolioMetricsDashboard } from "@/hooks/usePortfolioMetricsDashboard";
import { usePortfolioTasks } from "@/hooks/usePortfolioTasks";
import { useReportingStatus } from "@/hooks/useReportingStatus";
import { useActivity } from "@/hooks/useActivity";
import { useUrlPatch } from "@/hooks/useUrlState";
import { useSegmentFilter } from "@/hooks/useSegmentFilter";
import { CohortFilterSelect } from "@/components/investor/CohortFilterSelect";
import { useCohortFilter } from "@/hooks/useCohortFilter";
import { SegmentFilterSelect } from "@/components/investor/SegmentFilterSelect";
import { formatRequirementValue } from "@/lib/metricRequirements";
import { aggregateRowsForCompanies } from "@/lib/portfolioAggregates";
const NO_NAME = "Startup sin nombre";
import { buildAttentionRows, type AttentionRow } from "@/lib/portfolioIntelligence";
import { lastCompletePeriod, periodName } from "@/lib/variation";
import { CRITICALITY_LABELS, dueDatePill } from "@/lib/roadmap";
import { Compass } from "lucide-react";

// Briefing ejecutivo del portfolio — responde "¿qué está pasando?" en
// segundos, sin entrar pantalla por pantalla. No hay endpoint dedicado de
// "atención"/"resumen": se deriva client-side de reporting status (sin
// datos = atención) y tareas vencidas, ambos ya confirmados por backend —
// nunca se inventa un número que no salga de un endpoint real.
export default function InvestorOverview() {
  const { user, loading, role, fund_id, portfolio_company_ids, portfolio_company_names, email } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [reopen, setReopen] = useState(false);

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  // Otro perfil (startup o admin) en una pantalla de fondo: se explica, no se muestra su correo ni se redirige en silencio.
  if (role && role !== "investor") return <WrongRoleScreen />;

  if (!fund_id) {
    if (!dismissed || reopen) {
      return (
        <AppLayout>
          <NoMembershipScreen role="investor" email={email} onDismiss={() => { setDismissed(true); setReopen(false); }} />
        </AppLayout>
      );
    }
    return (
      <AppLayout>
        <div className="page-container">
          <NoMembershipBanner role="investor" onOpen={() => setReopen(true)} />
          <EmptyState icon={Compass} title="Todavía no hay nada para mostrar." description="Vas a ver el resumen de tu portfolio apenas te unas a un fondo." />
        </div>
      </AppLayout>
    );
  }

  const companies = portfolio_company_ids.map((id, i) => ({ id, name: portfolio_company_names[i] ?? NO_NAME }));
  return <InvestorOverviewContent companies={companies} />;
}

const PENDING_TASKS_LIMIT = 6;
const RECENT_UPDATES_LIMIT = 5;

function InvestorOverviewContent({ companies }: { companies: { id: string; name: string }[] }) {
  const navigate = useNavigate();
  const location = useLocation();
  const noStartups = companies.length === 0;
  const now = new Date();

  const { segments, segmentsFailed, retrySegments, selectedSegmentId, setSelectedSegmentId, filteredCompanies: segmentCompanies } = useSegmentFilter(companies);
  const cohort = useCohortFilter(segmentCompanies, true);
  const filteredCompanies = cohort.filtered;
  const patchUrl = useUrlPatch();
  const { requirements, loading: reqLoading, isError: reqFailed, errorStatus: reqStatus, retry: retryReq } = useMetricRequirements();
  const standardMandatory = useMemo(
    () => requirements.filter((r) => r.mandatory && r.metric_class === "standard"),
    [requirements]
  );
  // INV-02: el mismo período que Portfolio, el último mes completo. Nunca el mes en curso (parcial) ni "el último que traiga una fila".
  const latestPeriod = lastCompletePeriod();
  // Sin requisitos conocidos no se pide el dashboard: sin requirement_ids el servidor calcularía todo el portfolio. Si fallaron o no hay obligatorias estándar, no hay cifras que pedir.
  const dashEnabled = !reqLoading && !reqFailed && standardMandatory.length > 0;
  // El Resumen solo usa ese mes: se pide solo ese período (no seis meses) para que el servidor calcule menos.
  const { rows: dashRows, portfolioAggregates, loading: dashLoading, refreshing: dashRefreshing, failed: dashFailedRaw, rateLimited, forbidden, refetch: refetchDash } = usePortfolioMetricsDashboard(
    { period: latestPeriod },
    { requirementIds: standardMandatory.map((r) => r.requirement_id), segmentId: selectedSegmentId, enabled: dashEnabled }
  );
  const filteredIds = useMemo(() => new Set(filteredCompanies.map((c) => c.id)), [filteredCompanies]);

  const { rows: reportingRows, loading: reportingLoading, isError: reportingFailed, errorStatus: reportingStatus, reload: reloadReporting } = useReportingStatus(
    latestPeriod,
    filteredCompanies.map((c) => c.id),
    selectedSegmentId
  );
  const { tasks: allTasks, total: tasksTotal, loading: tasksLoading, isError: tasksFailed, errorStatus: tasksStatus, retry: retryTasks } = usePortfolioTasks({ page_size: 100, segment_id: selectedSegmentId });
  useUnauthorizedRedirect(tasksStatus);
  useUnauthorizedRedirect(reportingStatus);
  // INV-01: el servidor mezcla report_shared y document_uploaded y no filtra por tipo. Con 8 eventos, unos pocos documentos subidos
  // dejaban afuera Updates compartidos recientes; se pide una página amplia (tope del servidor: 200) y recentUpdates filtra y recorta.
  const { events, loading: activityLoading, isError: activityFailed, errorStatus: activityStatus, retry: retryActivity } = useActivity({ page_size: 50, segment_id: selectedSegmentId });
  // Un 401 en cualquier fuente lleva al login conservando el destino; no deja una tarjeta vacía.
  useUnauthorizedRedirect(activityStatus);
  useUnauthorizedRedirect(reqStatus);
  // Solo cuentan las startups visibles con el filtro activo: una fila de otra startup no se cuenta ni se muestra.
  const tasks = useMemo(() => allTasks.filter((t) => filteredIds.has(t.company_id)), [allTasks, filteredIds]);

  const attention = useMemo(
    () => buildAttentionRows({ reportingRows, tasks, visibleIds: filteredIds, names: new Map(filteredCompanies.map((c) => [c.id, c.name])) }),
    [reportingRows, tasks, filteredIds, filteredCompanies]
  );
  // Estado de Reporting de cada startup visible: sin su fila no se sabe si envió un Update, y eso no se da por bueno.
  const reportingById = useMemo(() => new Map(reportingRows.map((r) => [r.company_id, r.status])), [reportingRows]);
  const unreviewedNames = useMemo(
    () => (reportingFailed ? [] : filteredCompanies.filter((c) => !reportingById.has(c.id)).map((c) => c.name || NO_NAME)),
    [reportingFailed, filteredCompanies, reportingById]
  );
  // Todas las visibles sin ningún Update: depende solo de Reporting, no de las tareas.
  const neverSentAll = !reportingFailed && filteredCompanies.length > 0 && filteredCompanies.every((c) => reportingById.get(c.id) === "missing_data");
  // Un 401 ya redirige al login; cualquier otro fallo (403, 429, 500) es una fuente que no se pudo leer.
  const tasksSourceFailed = tasksFailed && tasksStatus !== 401;
  // La primera página no trajo todo: lo que no se ve no se puede dar por inexistente.
  const tasksTruncated = typeof tasksTotal === "number" && tasksTotal > allTasks.length;
  // El servidor ordena vencidas primero: si la última cargada ya no está vencida, todas las vencidas entraron en la página.
  const overduePartial = tasksTruncated && !!allTasks[allTasks.length - 1]?.is_overdue;
  const dashFailed = !!(dashFailedRaw || rateLimited || forbidden);
  const dashStatus = forbidden ? 403 : rateLimited ? 429 : null;

  // Vencidas primero, luego por fecha, sin fecha al final. El sort es estable: el resto conserva el orden del servidor.
  const openTasks = useMemo(() => {
    const rank = (t: { is_overdue: boolean; due_date: string | null }) => (t.is_overdue ? 0 : t.due_date ? 1 : 2);
    return tasks
      .filter((t) => t.status !== "done")
      .sort((a, b) => rank(a) - rank(b) || (a.due_date && b.due_date ? a.due_date.localeCompare(b.due_date) : 0));
  }, [tasks]);
  const pendingTasks = useMemo(() => openTasks.slice(0, PENDING_TASKS_LIMIT), [openTasks]);
  // Con un batch elegido, la actividad de otras startups no se muestra (ADR-0059).
  const sharedUpdates = useMemo(
    () => events.filter((e) => e.type === "report_shared" && (!cohort.selected || filteredIds.has(e.company_id))),
    [events, cohort.selected, filteredIds]
  );
  const recentUpdates = useMemo(() => sharedUpdates.slice(0, RECENT_UPDATES_LIMIT), [sharedUpdates]);

  // El dashboard es lo más lento: no bloquea el resto. Solo las cifras que salen de él muestran su skeleton.
  // refreshing = se ve lo de otra consulta (por ejemplo antes de conocer los requisitos): no se presenta como el dato pedido.
  const dashPending = !dashEnabled || dashLoading || !!dashRefreshing;
  const loading = reportingLoading || tasksLoading || !!reqLoading;

  return (
    <AppLayout>
      <div className="page-container space-y-8">
        <PageHeader
          title="Resumen"
          subtitle={noStartups ? "Cómo van las startups de tu portfolio y qué necesita tu atención." : `Cómo van las startups de tu portfolio y qué necesita tu atención. ${filteredCompanies.length} startup${filteredCompanies.length === 1 ? "" : "s"}.`}
          action={
            noStartups ? undefined : (
            <div className="flex flex-wrap items-center gap-2">
              {cohort.available && <CohortFilterSelect cohorts={cohort.cohorts} value={cohort.selected} onChange={cohort.setSelected} />}
              <SegmentFilterSelect failed={segmentsFailed} onRetry={retrySegments} segments={segments} value={selectedSegmentId} onChange={setSelectedSegmentId} />
            </div>
            )
          }
        />
        {/* Fondo nuevo (sin startups y perfil vacío): primer ingreso por el onboarding, una sola vez. */}
        {noStartups && <FundOnboardingRedirect />}
        {/* Con o sin startups, la fila deja retomar el perfil; sin startups va debajo del vacío, que sigue siendo la acción principal. */}
        {!noStartups && <FundOnboardingRow />}
        <MemberWelcomeCard kind="fund" />

        {cohort.loadError && (
          <LoadError what="el filtro por batch" status={cohort.loadError.status} onRetry={cohort.loadError.retry} forbiddenHint="Si crees que es un error, pide acceso al dueño de tu fondo." className="p-4" />
        )}
        {companies.length === 0 ? (
          <FundOnboardingGate>
            <NoStartupsEmpty icon={Compass} />
            <FundOnboardingRow />
          </FundOnboardingGate>
        ) : filteredCompanies.length === 0 ? (
          <EmptyState
            icon={Compass}
            title="Ninguna startup coincide con estos filtros."
            action={{ label: "Quitar filtros", onClick: () => patchUrl({ segment: null, cohort: null }, { replace: true }) }}
          />
        ) : loading ? (
          <LoadingState variant="centered" className="py-12" />
        ) : (
          <>
            {reqFailed ? (
              <LoadError what="las métricas obligatorias" status={reqStatus} onRetry={retryReq} forbiddenHint="Si crees que es un error, pide acceso al dueño de tu fondo." />
            ) : standardMandatory.length === 0 ? (
              <EmptyState
                icon={Compass}
                title="Todavía no tienes métricas estándar marcadas como obligatorias."
                description="Aquí verás el total de cada métrica de tu portfolio, para saber cómo va en conjunto. Márcalas como obligatorias en Requisitos."
                compact
                secondaryAction={{ label: "Ir a Requisitos", onClick: () => navigate("/requisitos") }}
              />
            ) : dashFailed ? (
              <LoadError what="los indicadores del portfolio" status={dashStatus} onRetry={() => void refetchDash()} forbiddenHint="Si crees que es un error, pide acceso al dueño de tu fondo." />
            ) : (
              <MetricsGrid pending={dashPending}>
                {standardMandatory.map((r) => {
                  // Con un batch elegido el servidor no conoce el filtro: se recalcula con las filas de las startups visibles.
                  const agg = latestPeriod
                    ? cohort.selected
                      ? aggregateRowsForCompanies(dashRows, r.requirement_id, latestPeriod, filteredIds)
                      : portfolioAggregates[r.requirement_id]?.[latestPeriod]
                    : undefined;
                  // Un faltante no es cero: si el total sale de menos startups que las visibles, se dice cuántas aportan dato.
                  const withData = latestPeriod && cohort.selected ? (agg?.count_with_data ?? 0) : agg?.count_with_data ?? (agg ? undefined : 0);
                  const partial = typeof withData === "number" && withData < filteredCompanies.length;
                  const value = agg ? (r.value_type === "percentage" ? agg.avg : agg.sum) ?? null : null;
                  return (
                    <StatTile
                      key={r.requirement_id}
                      label={r.name}
                      state={dashPending ? "loading" : "ready"}
                      value={!dashPending && value !== null && value !== undefined ? formatRequirementValue(value, r) : null}
                      context={withData === 0 && partial ? `Ninguna startup cargó este dato en ${periodName(latestPeriod, now.getFullYear())}` : `Datos de ${periodName(latestPeriod, now.getFullYear())}${partial ? ` · ${r.value_type === "percentage" ? "promedio" : "suma"} de ${withData} de ${filteredCompanies.length} startups (${filteredCompanies.length - (withData as number)} sin dato)` : ""}`}
                    />
                  );
                })}
                <StatTile label="Startups" value={String(filteredCompanies.length)} />
              </MetricsGrid>
            )}

            <div className="grid lg:grid-cols-2 gap-4 items-start">
              <AttentionCard
                rows={attention}
                singleName={filteredCompanies.length === 1 ? filteredCompanies[0].name : null}
                monthLabel={periodName(latestPeriod).toLowerCase()}
                filterActive={!!cohort.selected || !!selectedSegmentId}
                neverSentAll={neverSentAll}
                unreviewedNames={unreviewedNames}
                overduePartial={overduePartial}
                reportingFailed={!!reportingFailed}
                tasksFailed={tasksSourceFailed}
                loadedTasks={allTasks.length}
                onRetryReporting={reloadReporting}
                onRetryTasks={retryTasks}
                onSeeAll={() => navigate("/tasks")}
              />

              <Card title="Tareas pendientes">
                {tasksFailed ? (
                  tasksStatus === 401 ? null : <LoadError what="las tareas" status={tasksStatus} onRetry={retryTasks} forbiddenHint="Si crees que es un error, pide acceso al dueño de tu fondo." bordered={false} className="p-4" />
                ) : pendingTasks.length === 0 ? (
                  <>
                    <div className="text-base text-text-secondary">
                      {tasksTruncated ? (
                        <p>No hay tareas abiertas entre las primeras {allTasks.length} que revisamos.</p>
                      ) : (
                        <>
                          <p>Tus startups no tienen tareas pendientes.</p>
                          <p>Aquí verás las tareas que tu fondo les pidió y siguen abiertas.</p>
                        </>
                      )}
                    </div>
                    <div>
                      {tasksTruncated ? (
                        <ActionLink asChild><Link to="/tasks">Ver todas en Tareas</Link></ActionLink>
                      ) : (
                        <Button onClick={() => navigate("/tasks")}>Ir a Tareas</Button>
                      )}
                    </div>
                  </>
                ) : (
                  <CardRows>
                    {pendingTasks.map((t) => {
                      const startupName = t.company_name || filteredCompanies.find((c) => c.id === t.company_id)?.name || NO_NAME;
                      const pill = dueDatePill(t.due_date, t.is_overdue) ?? (t.is_overdue ? "Vencida" : CRITICALITY_LABELS[t.criticality]);
                      return (
                        <CardRow key={t.startup_task_id}>
                          <Link
                            to={`/companies/${t.company_id}?tab=tasks`}
                            state={originState(location)}
                            aria-label={`Abrir tareas de ${startupName}: ${t.title}`}
                            className="hit-target w-full min-w-0 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-left rounded-btn hover:underline focus-visible:outline-none focus-visible:shadow-focus"
                          >
                            <span className="min-w-0">
                              <span className="block truncate">{t.title}</span>
                              <span className="block truncate text-xs text-text-secondary">{startupName}</span>
                            </span>
                            <Badge variant={t.is_overdue ? "warning" : "neutral"} className="shrink-0">
                              {pill}
                            </Badge>
                          </Link>
                        </CardRow>
                      );
                    })}
                  </CardRows>
                )}
                {!tasksFailed && openTasks.length > pendingTasks.length && (
                  <div className="space-y-1">
                    <p className="text-xs text-text-secondary">
                      Se muestran las primeras {pendingTasks.length} de {openTasks.length} tareas pendientes.
                    </p>
                    <ActionLink asChild><Link to="/tasks">Ver todas en Tareas</Link></ActionLink>
                  </div>
                )}
              </Card>

              <Card title="Updates recientes">
                {activityLoading ? (
                  <LoadingState variant="inline" />
                ) : activityFailed ? (
                  activityStatus === 401 ? null : <LoadError what="los Updates recientes" status={activityStatus} onRetry={retryActivity} forbiddenHint="Si crees que es un error, pide acceso al dueño de tu fondo." bordered={false} className="p-4" />
                ) : recentUpdates.length === 0 ? (
                  <div className="text-base text-text-secondary">
                    {cohort.selected ? (
                      <p>Las startups de este batch no enviaron Updates entre los movimientos recientes del portfolio.</p>
                    ) : (
                      <p>Ninguna startup envió Updates entre los movimientos recientes del portfolio.</p>
                    )}
                    <p>Aquí verás los Updates que tus startups te envíen, para leerlos sin entrar a cada una.</p>
                  </div>
                ) : (
                  <CardRows>
                    {recentUpdates.map((e, i) => (
                      <CardRow key={`${e.related_id}-${i}`}>
                        <button
                          type="button"
                          onClick={() => navigate(`/companies/${e.company_id}?tab=updates`, { state: originState(location) })}
                          className="hit-target w-full min-w-0 flex items-center justify-between gap-3 text-left rounded-btn hover:underline focus-visible:outline-none focus-visible:shadow-focus"
                        >
                          <span className="truncate">{e.summary}</span>
                          <span className="text-xs text-text-secondary shrink-0">
                            {new Date(e.occurred_at).toLocaleDateString("es-AR", { day: "2-digit", month: "short" })}
                          </span>
                        </button>
                      </CardRow>
                    ))}
                  </CardRows>
                )}
                {!activityLoading && !activityFailed && sharedUpdates.length > recentUpdates.length && (
                  <p className="text-xs text-text-secondary">
                    Se muestran los {RECENT_UPDATES_LIMIT} Updates más recientes.
                  </p>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}

// Mientras llegan las cifras del dashboard, un solo anuncio para todo el bloque (no uno por tarjeta).
function MetricsGrid({ pending, children }: { pending: boolean; children: ReactNode }) {
  const cls = "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4";
  return pending ? <SkeletonGroup label="Cargando los indicadores del portfolio" className={cls}>{children}</SkeletonGroup> : <div className={cls}>{children}</div>;
}

// Con 7 filas se muestran todas: plegar para ocultar una sola obliga a un clic que no ahorra nada.
const ATTENTION_FOLD_AT = 8;
const ATTENTION_VISIBLE = 6;

function AttentionCard({
  rows,
  singleName,
  monthLabel,
  filterActive,
  neverSentAll,
  unreviewedNames,
  overduePartial,
  reportingFailed,
  tasksFailed,
  loadedTasks,
  onRetryReporting,
  onRetryTasks,
  onSeeAll,
}: {
  rows: AttentionRow[];
  singleName: string | null;
  monthLabel: string;
  filterActive: boolean;
  neverSentAll: boolean;
  unreviewedNames: string[];
  overduePartial: boolean;
  reportingFailed: boolean;
  tasksFailed: boolean;
  loadedTasks: number;
  onRetryReporting: () => void;
  onRetryTasks: () => void;
  onSeeAll: () => void;
}) {
  const location = useLocation();
  const [expanded, setExpanded] = useState(false);

  // Las dos fuentes fallaron: no hay nada que mostrar ni que afirmar.
  if (reportingFailed && tasksFailed) {
    return (
      <Card title="Necesitan atención">
        <LoadError
          what="las startups que necesitan atención"
          onRetry={() => { onRetryReporting(); onRetryTasks(); }}
          forbiddenHint="Si crees que es un error, pide acceso al dueño de tu fondo."
          bordered={false}
          className="p-4"
        />
      </Card>
    );
  }

  // Si ninguna startup envió un Update, la línea lo dice una vez y las filas solo muestran tareas vencidas.
  const shownRows = neverSentAll ? rows.filter((r) => r.overdue > 0) : rows;
  const folded = shownRows.length >= ATTENTION_FOLD_AT && !expanded;
  const shown = folded ? shownRows.slice(0, ATTENTION_VISIBLE) : shownRows;
  const anyFailed = reportingFailed || tasksFailed;
  const hasNotes = reportingFailed || tasksFailed || unreviewedNames.length > 0 || overduePartial;
  const empty = !anyFailed && unreviewedNames.length === 0 && !overduePartial && !neverSentAll && shownRows.length === 0;
  const unreviewedText = unreviewedNames.length > 3 ? `${unreviewedNames.slice(0, 3).join(", ")} y ${unreviewedNames.length - 3} más` : unreviewedNames.join(", ");

  return (
    <Card title="Necesitan atención">
      {neverSentAll && (
        <p className="text-base text-text-secondary">
          {singleName
            ? `Todavía no tienes Updates de ${singleName}. Aquí verás cada mes si no te envía uno.`
            : `Todavía no tienes Updates de ${filterActive ? "las startups de este filtro" : "tus startups"}. Aquí verás cada mes las que no te envíen uno.`}
        </p>
      )}
      {shownRows.length > 0 && (
        <CardRows id="attention-rows">
          {shown.map((r) => (
            <CardRow key={r.company_id}>
              <Link
                to={`/companies/${r.company_id}?tab=${r.overdue > 0 ? "tasks" : "updates"}`}
                state={originState(location)}
                className="hit-target w-full min-w-0 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-left rounded-btn hover:underline focus-visible:outline-none focus-visible:shadow-focus"
              >
                <span className="min-w-0 truncate">{r.company_name}</span>
                <span className="flex flex-wrap items-center gap-2">
                  {r.update && !neverSentAll && <Badge variant="warning" className="shrink-0">{`Sin update en ${monthLabel}`}</Badge>}
                  {r.overdue > 0 && <Badge variant="warning" className="shrink-0">{`${r.overdue} tarea${r.overdue === 1 ? "" : "s"} vencida${r.overdue === 1 ? "" : "s"}`}</Badge>}
                </span>
              </Link>
            </CardRow>
          ))}
        </CardRows>
      )}
      {empty && (
        <div className="text-base text-text-secondary">
          <p>
            {filterActive
              ? `Todas las startups de este filtro te enviaron un Update desde el 1 de ${monthLabel} y no tienen tareas vencidas.`
              : `Todas tus startups te enviaron un Update desde el 1 de ${monthLabel} y no tienen tareas vencidas.`}
          </p>
        </div>
      )}

      {shownRows.length >= ATTENTION_FOLD_AT && (
        <div>
          <ActionLink asChild>
            <button type="button" aria-expanded={expanded} aria-controls="attention-rows" onClick={() => setExpanded((v) => !v)}>
              {expanded ? "Ver menos" : `Ver todas (${shownRows.length})`}
            </button>
          </ActionLink>
        </div>
      )}

      {/* Siempre montado: un aviso que aparece después se anuncia a un lector de pantalla. */}
      <div className={hasNotes ? "space-y-1 text-base text-text-secondary" : undefined} aria-live="polite">
        {reportingFailed && (
          <p>
            No pudimos revisar los Updates de tus startups.{" "}
            <ActionLink asChild><button type="button" onClick={onRetryReporting}>Reintentar</button></ActionLink>
          </p>
        )}
        {unreviewedNames.length > 0 && (
          <p>
            No pudimos revisar los Updates de {unreviewedText}.{" "}
            <ActionLink asChild><button type="button" onClick={onRetryReporting}>Reintentar</button></ActionLink>
          </p>
        )}
        {tasksFailed && (
          <p>
            No pudimos revisar las tareas vencidas.{" "}
            <ActionLink asChild><button type="button" onClick={onRetryTasks}>Reintentar</button></ActionLink>
          </p>
        )}
        {!tasksFailed && overduePartial && (
          <p>
            Revisamos las primeras {loadedTasks} tareas y puede haber más vencidas.{" "}
            <ActionLink asChild><button type="button" onClick={onSeeAll}>Ver todas en Tareas</button></ActionLink>
          </p>
        )}
      </div>
    </Card>
  );
}
