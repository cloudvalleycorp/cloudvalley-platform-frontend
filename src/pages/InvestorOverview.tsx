import { useMemo, useState } from "react";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useNavigate } from "react-router-dom";
import { NoStartupsEmpty } from "@/components/investor/NoStartupsEmpty";
import { useAuth } from "@/contexts/AuthContext";
import { FundOnboardingRow } from "@/components/onboarding/FundOnboardingRow";
import { MemberWelcomeCard } from "@/components/onboarding/MemberWelcomeCard";
import { AppLayout } from "@/components/AppLayout";
import { NoMembershipScreen, NoMembershipBanner } from "@/components/NoMembershipScreen";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { LoadingState } from "@/components/LoadingState";
import { Badge, Button, Card, CardRow, CardRows, StatTile } from "@/components/ds";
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
import { toPeriodString } from "@/lib/metricPeriod";
import { CRITICALITY_LABELS } from "@/lib/roadmap";
import { Compass } from "lucide-react";

// Briefing ejecutivo del portfolio — responde "¿qué está pasando?" en
// segundos, sin entrar pantalla por pantalla. No hay endpoint dedicado de
// "atención"/"resumen": se deriva client-side de reporting status (sin
// datos = atención) y tareas vencidas, ambos ya confirmados por backend —
// nunca se inventa un número que no salga de un endpoint real.
export default function InvestorOverview() {
  const { user, loading, role, fund_id, portfolio_company_ids, portfolio_company_names, email, is_owner } = useAuth();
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

  const companies = portfolio_company_ids.map((id, i) => ({ id, name: portfolio_company_names[i] ?? "Sin dato" }));
  return <InvestorOverviewContent companies={companies} isOwner={!!is_owner} />;
}

function InvestorOverviewContent({ companies, isOwner }: { companies: { id: string; name: string }[]; isOwner: boolean }) {
  const navigate = useNavigate();
  const noStartups = companies.length === 0;
  const now = new Date();
  const currentPeriod = toPeriodString(now.getMonth() + 1, now.getFullYear());

  const { segments, selectedSegmentId, setSelectedSegmentId, filteredCompanies: segmentCompanies } = useSegmentFilter(companies);
  const cohort = useCohortFilter(segmentCompanies, true);
  const filteredCompanies = cohort.filtered;
  const patchUrl = useUrlPatch();
  const { requirements } = useMetricRequirements();
  const standardMandatory = useMemo(
    () => requirements.filter((r) => r.mandatory && r.metric_class === "standard"),
    [requirements]
  );
  const { rows, portfolioAggregates, loading: dashLoading } = usePortfolioMetricsDashboard(
    { range: "last_6_months" },
    { requirementIds: standardMandatory.map((r) => r.requirement_id), segmentId: selectedSegmentId }
  );
  const latestPeriod = rows[0]?.values ? Object.keys(rows[0].values).sort().at(-1) : undefined;

  const { rows: reportingRows, loading: reportingLoading } = useReportingStatus(
    currentPeriod,
    filteredCompanies.map((c) => c.id),
    selectedSegmentId
  );
  const { tasks, loading: tasksLoading, isError: tasksFailed, errorStatus: tasksStatus, retry: retryTasks } = usePortfolioTasks({ page_size: 100, segment_id: selectedSegmentId });
  useUnauthorizedRedirect(tasksStatus);
  const { events, loading: activityLoading } = useActivity({ page_size: 8, segment_id: selectedSegmentId });

  const attention = useMemo(() => {
    const items: { company_id: string; company_name: string; reason: string }[] = [];
    for (const r of reportingRows) {
      if (r.status === "missing_data") items.push({ company_id: r.company_id, company_name: r.company_name, reason: "Sin reportar" });
    }
    const overdueByCompany = new Map<string, number>();
    for (const t of tasks) {
      if (t.is_overdue && t.status !== "done") overdueByCompany.set(t.company_id, (overdueByCompany.get(t.company_id) ?? 0) + 1);
    }
    for (const [company_id, count] of overdueByCompany) {
      const name = filteredCompanies.find((c) => c.id === company_id)?.name ?? "Sin dato";
      items.push({ company_id, company_name: name, reason: `${count} tarea${count === 1 ? "" : "s"} vencida${count === 1 ? "" : "s"}` });
    }
    return items;
  }, [reportingRows, tasks, filteredCompanies]);

  const pendingTasks = useMemo(
    () => tasks.filter((t) => t.status !== "done").slice(0, 6),
    [tasks]
  );
  const recentUpdates = useMemo(
    () => events.filter((e) => e.type === "report_shared").slice(0, 5),
    [events]
  );

  const loading = dashLoading || reportingLoading || tasksLoading;

  return (
    <AppLayout>
      <div className="page-container space-y-8">
        <PageHeader
          title="Overview"
          subtitle={noStartups ? "Cómo van las startups de tu portfolio y qué necesita tu atención." : `Cómo van las startups de tu portfolio y qué necesita tu atención. ${filteredCompanies.length} startup${filteredCompanies.length === 1 ? "" : "s"}.`}
          action={
            noStartups ? undefined : (
            <div className="flex flex-wrap items-center gap-2">
              {cohort.available && <CohortFilterSelect cohorts={cohort.cohorts} value={cohort.selected} onChange={cohort.setSelected} />}
              <SegmentFilterSelect segments={segments} value={selectedSegmentId} onChange={setSelectedSegmentId} />
            </div>
            )
          }
        />
        {/* Sin startups conectadas la primera pantalla es solo el vacío: el aviso de perfil vuelve cuando hay contenido. */}
        {!noStartups && <FundOnboardingRow />}
        <MemberWelcomeCard kind="fund" />

        {cohort.loadError && (
          <LoadError what="el filtro por batch" status={cohort.loadError.status} onRetry={cohort.loadError.retry} forbiddenHint="Si crees que es un error, pide acceso al dueño de tu fondo." className="p-4" />
        )}
        {companies.length === 0 ? (
          <NoStartupsEmpty icon={Compass} />
        ) : filteredCompanies.length === 0 ? (
          <EmptyState
            icon={Compass}
            title="Ninguna startup coincide con estos filtros."
            action={{ label: "Quitar filtros", onClick: () => patchUrl({ segmento: null, cohorte: null }, { replace: true }) }}
          />
        ) : loading ? (
          <LoadingState variant="centered" className="py-12" />
        ) : (
          <>
            {standardMandatory.length === 0 ? (
              <EmptyState
                icon={Compass}
                title="Todavía no tienes métricas estándar marcadas como obligatorias."
                description={
                  isOwner
                    ? "Aquí verás el total de cada métrica de tu portfolio, para saber cómo va en conjunto. Márcalas como obligatorias en Requisitos."
                    : "Aquí verás el total de cada métrica de tu portfolio. El dueño de tu fondo las marca como obligatorias en Requisitos."
                }
                compact
                secondaryAction={isOwner ? { label: "Ir a Requisitos", onClick: () => navigate("/requisitos") } : undefined}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {standardMandatory.map((r) => {
                  const agg = latestPeriod ? portfolioAggregates[r.requirement_id]?.[latestPeriod] : undefined;
                  const value = agg ? (r.value_type === "percentage" ? agg.avg : agg.sum) ?? null : null;
                  return (
                    <StatTile
                      key={r.requirement_id}
                      label={r.name}
                      value={value !== null && value !== undefined ? formatRequirementValue(value, r) : null}
                    />
                  );
                })}
                <StatTile label="Startups" value={String(filteredCompanies.length)} />
              </div>
            )}

            <div className="grid lg:grid-cols-2 gap-4 items-start">
              <Card title="Necesitan atención">
                {attention.length === 0 && tasksFailed ? (
                  // Sin las tareas no se sabe si hay vencidas: no se afirma que nada necesita atención.
                  <p className="text-base text-text-secondary">No pudimos revisar las tareas vencidas. Reintenta desde Tareas pendientes.</p>
                ) : attention.length === 0 ? (
                  <div className="text-base text-text-secondary">
                    <p>Ninguna startup necesita atención ahora.</p>
                    <p>Aquí verás las que no reportaron el mes o tienen tareas vencidas.</p>
                  </div>
                ) : (
                  <CardRows>
                    {attention.slice(0, 6).map((a, i) => (
                      <CardRow key={`${a.company_id}-${i}`}>
                        <button
                          type="button"
                          onClick={() => navigate(`/companies/${a.company_id}`)}
                          className="hit-target w-full min-w-0 flex items-center justify-between gap-3 text-left rounded-btn hover:underline focus-visible:outline-none focus-visible:shadow-focus"
                        >
                          <span className="truncate">{a.company_name}</span>
                          <Badge variant="warning" className="shrink-0">{a.reason}</Badge>
                        </button>
                      </CardRow>
                    ))}
                  </CardRows>
                )}
              </Card>

              <Card title="Tareas pendientes">
                {tasksFailed ? (
                  tasksStatus === 401 ? null : <LoadError what="las tareas" status={tasksStatus} onRetry={retryTasks} forbiddenHint="Si crees que es un error, pídele acceso al dueño de tu fondo." bordered={false} className="p-4" />
                ) : pendingTasks.length === 0 ? (
                  <>
                    <div className="text-base text-text-secondary">
                      <p>Sin tareas pendientes.</p>
                      <p>Aquí verás las tareas que pediste a tus startups y siguen abiertas.</p>
                    </div>
                    <div>
                      <Button onClick={() => navigate("/tasks")}>Ir a Tasks</Button>
                    </div>
                  </>
                ) : (
                  <CardRows>
                    {pendingTasks.map((t) => (
                      <CardRow key={t.startup_task_id}>
                        <button
                          type="button"
                          onClick={() => navigate(`/companies/${t.company_id}?tab=tasks`)}
                          className="hit-target w-full min-w-0 flex items-center justify-between gap-3 text-left rounded-btn hover:underline focus-visible:outline-none focus-visible:shadow-focus"
                        >
                          <span className="truncate">{t.title}</span>
                          <Badge variant={t.is_overdue ? "warning" : "neutral"} className="shrink-0">
                            {t.is_overdue ? "Vencida" : CRITICALITY_LABELS[t.criticality]}
                          </Badge>
                        </button>
                      </CardRow>
                    ))}
                  </CardRows>
                )}
              </Card>

              <Card title="Updates recientes">
                {activityLoading ? (
                  <LoadingState variant="inline" />
                ) : recentUpdates.length === 0 ? (
                  <div className="text-base text-text-secondary">
                    <p>Todavía no hay updates.</p>
                    <p>Aquí verás los updates que tus startups te envíen, para leerlos sin entrar a cada una.</p>
                  </div>
                ) : (
                  <CardRows>
                    {recentUpdates.map((e, i) => (
                      <CardRow key={`${e.related_id}-${i}`}>
                        <button
                          type="button"
                          onClick={() => navigate(`/companies/${e.company_id}?tab=updates`)}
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
              </Card>
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}
