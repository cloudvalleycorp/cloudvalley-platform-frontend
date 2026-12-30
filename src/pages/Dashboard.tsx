import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { PageTitle } from "@/components/PageHeader";
import { Card } from "@/components/ds";
import { NoMembershipScreen } from "@/components/NoMembershipScreen";
import { useAuth } from "@/contexts/AuthContext";
import { useFinancialMetrics } from "@/hooks/useFinancialMetrics";
import { useRoadmap } from "@/hooks/useRoadmap";
import { useFirstUseProgress } from "@/hooks/useFirstUseProgress";
import { useSheetsSources } from "@/hooks/useSheetsSources";
import { SHEETS_VISIBLE } from "@/lib/features";
import { useEvaluatedMetrics } from "@/hooks/useEvaluatedMetrics";
import { collectDataHealthIssues } from "@/lib/dataHealthIssues";
import { LIST_DATA_HEALTH_ISSUES_URL, type DataHealthIssue } from "@/lib/metricIntelligence";
import { periodRange, toPeriodString } from "@/lib/metricPeriod";
import { DashboardKpiError, defaultDashboardKpiIds, mergeKpiSeries, type KpiSaveOutcome } from "@/lib/dashboardKpis";
import { useDashboardKpis } from "@/hooks/useDashboardKpis";
import { useFirstUseGuideHidden } from "@/hooks/useFirstUseGuideHidden";
import type { RoadmapTask } from "@/lib/roadmap";

import { CompanyHealthStrip } from "@/components/dashboard/CompanyHealthStrip";
import { ReportViewsSection } from "@/components/dashboard/ReportViewsSection";
import { ActionCenterSection } from "@/components/dashboard/ActionCenterSection";
import { DataReadinessSection } from "@/components/dashboard/DataReadinessSection";
import { FirstUseGuide } from "@/components/dashboard/FirstUseGuide";
import { FundRequirementsCard } from "@/components/dashboard/FundRequirementsCard";
import { lastCompletePeriod, periodName } from "@/lib/variation";
import { CompleteSettingsCard } from "@/components/dashboard/CompleteSettingsCard";
import { MemberWelcomeCard } from "@/components/onboarding/MemberWelcomeCard";
import { OnboardingRedirect } from "@/components/dashboard/OnboardingRedirect";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { LoadingState } from "@/components/LoadingState";
import { useReadOnly } from "@/hooks/useReadOnly";
import { useUrlState } from "@/hooks/useUrlState";
import { RoadmapTaskDetailSheet } from "@/components/roadmap/RoadmapTaskDetailSheet";
import { useCompanySettings } from "@/hooks/useCompanySettings";

// Arreglo estable: un [] nuevo en cada render reiniciaría el borrador del selector
// de KPIs mientras está abierto.
const NO_KPI_IDS: string[] = [];

export default function Dashboard() {
  // user.id NO es el id real del usuario (alias legacy a company_id, ver
  // AuthContext.tsx) — para comparar "es mi propia tarea" hace falta user_id.
  const { role, company_id, email, full_name, loading: authLoading, user, is_owner } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    if (searchParams.get("message") === "email_updated") {
      toast.success("Tu correo fue actualizado correctamente");
      const next = new URLSearchParams(searchParams);
      next.delete("message");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);


  // 12 meses alcanza para KPIs + comparación de período.
  const financialRange = useMemo(() => {
    const now = new Date();
    return periodRange({ month: now.getMonth() + 1, year: now.getFullYear() }, 12);
  }, []);
  // periodRange(period, N) devuelve N+1 períodos (incluye ambos extremos,
  // ver metricPeriod.ts) — evaluate-metrics rechaza más de 12 períodos por
  // request (400 real), así que acá va con 11 meses atrás, para quedar en 12.
  const periodSpec = useMemo(() => {
    const now = new Date();
    const r = periodRange({ month: now.getMonth() + 1, year: now.getFullYear() }, 11);
    return { period_from: r.from, period_to: r.to };
  }, []);

  const financial = useFinancialMetrics(company_id ?? null, financialRange);
  const roadmap = useRoadmap(company_id ?? null);
  useUnauthorizedRedirect(roadmap.errorStatus);
  useUnauthorizedRedirect(financial.errorStatus);
  // Sin ningún valor cargado el inicio es solo el saludo y los primeros pasos: KPIs, tareas y alertas vuelven con datos reales.
  const firstUse = useFirstUseProgress(company_id ?? null, !!is_owner, true);
  const hasData = firstUse.hasValue;
  // Si falla la lectura de valores, el inicio no puede decir "sin datos": avisa del fallo y deja reintentar.
  const valuesFailed = !!firstUse.valuesFailed;
  useUnauthorizedRedirect(firstUse.valuesErrorStatus ?? null);
  // La guía muestra la explicación de solo lectura cuando se ve; la franja de KPIs solo si la guía no se ve (una sola vez).
  // Sigue el "Ocultar guía" hecho en esta sesión (estado compartido con la guía): al ocultarla, la explicación sigue visible una vez.
  const [guideHidden] = useFirstUseGuideHidden(company_id ?? null);
  const guideShown =
    !!company_id &&
    !guideHidden &&
    !firstUse.loading &&
    !firstUse.isError &&
    !(firstUse.hasValue && firstUse.hasReport && (!is_owner || firstUse.hasShare));
  const sources = useSheetsSources(company_id ?? null, !!is_owner && SHEETS_VISIBLE);
  // En solo lectura el servidor rechaza las escrituras: los vacíos explican la salida en vez de ofrecerlas.
  const { explanation: writeBlocked } = useReadOnly();

  // KPIs elegidos por la startup, guardados en el backend. Sin selección
  // guardada se usa el default. Mientras carga no se evalúa nada, así no se
  // calcula el default para después reemplazarlo.
  const defaultKpiIds = useMemo(() => defaultDashboardKpiIds(financial.metrics), [financial.metrics]);
  const kpisCompanyId = role === "user" ? company_id ?? null : null;
  const { kpiIds, loading: kpisLoading, error: kpisError, isSaved: kpisSaved, retry: retryKpis, saving: kpisSaving, saveKpis } = useDashboardKpis(kpisCompanyId, defaultKpiIds);
  const companySettings = useCompanySettings();
  const kpiValues = useEvaluatedMetrics(company_id ?? null, kpisLoading ? NO_KPI_IDS : kpiIds, periodSpec, "actual");

  // evaluate-metrics no devuelve las métricas de carga: salen de los registros, como en el Explorador.
  const kpiSeries = useMemo(() => {
    const now = new Date();
    return mergeKpiSeries(kpiIds, financial.metrics, kpiValues.values, financial.entries, toPeriodString(now.getMonth() + 1, now.getFullYear()));
  }, [kpiIds, financial.metrics, financial.entries, kpiValues.values]);

  const handleChangeKpis = async (ids: string[]): Promise<KpiSaveOutcome> => {
    try {
      await saveKpis(ids);
      return { ok: true };
    } catch (err) {
      const invalidIds = err instanceof DashboardKpiError ? err.invalidMetricIds : [];
      if (invalidIds.length > 0) {
        // El catálogo cambió (métrica archivada o borrada): se refresca para que
        // el selector no la vuelva a ofrecer.
        void financial.reload();
      }
      const message =
        err instanceof DashboardKpiError ? err.message : "No pudimos guardar la selección. Revisa tu conexión y prueba de nuevo.";
      return { ok: false, message, invalidIds };
    }
  };

  // list-data-health-issues — mismo endpoint que Metrics > Salud de datos.
  const [backendHealthIssues, setBackendHealthIssues] = useState<DataHealthIssue[]>([]);
  const [healthError, setHealthError] = useState(false);
  const [healthAttempt, setHealthAttempt] = useState(0);
  useEffect(() => {
    // Solo el dueño lee la salud de los datos: a un miembro el servidor le responde 403.
    // Los avisos del servidor son de planillas (mapeos y valores atípicos): con planillas ocultas no se piden.
    if (!company_id || !is_owner || !SHEETS_VISIBLE) return;
    fetch(`${LIST_DATA_HEALTH_ISSUES_URL}?company_id=${encodeURIComponent(company_id)}`, { credentials: "include" })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.json();
      })
      .then((data) => {
        setBackendHealthIssues(Array.isArray(data?.issues) ? data.issues : []);
        setHealthError(false);
      })
      .catch(() => {
        setBackendHealthIssues([]);
        setHealthError(true);
      });
  }, [company_id, is_owner, healthAttempt]);

  const healthIssues = useMemo(
    () =>
      collectDataHealthIssues({
        accounts: sources.accounts,
        connections: sources.connections,
        metrics: financial.metrics,
        importLogs: financial.logs,
        rawFields: sources.rawFields,
        warnings: financial.warnings,
        backendIssues: backendHealthIssues,
      }),
    [sources.accounts, sources.connections, financial.metrics, financial.logs, sources.rawFields, financial.warnings, backendHealthIssues]
  );
  // El detalle de una tarea se abre sobre el Dashboard y vive en ?task= (FND-33): Atrás lo cierra, cerrar
  // reemplaza la entrada, recargar lo reabre. Cumplir y subir no cambian: se hacen con la fila o en Tareas.
  const [taskParam, setTaskParam] = useUrlState<string>("task", "");
  const openTask = useMemo(
    () => (taskParam ? (roadmap.tasks.find((t) => t.startup_task_id === taskParam) ?? null) : null),
    [taskParam, roadmap.tasks],
  );
  // Regla 9: una tarea que ya no existe se avisa y se limpia de la URL; con la carga fallida o en curso no se decide nada.
  useEffect(() => {
    if (!taskParam || roadmap.loading || roadmap.error) return;
    if (!roadmap.tasks.some((t) => t.startup_task_id === taskParam)) {
      toast.info("No encontramos esa tarea. Puede que se haya eliminado.");
      setTaskParam("", { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskParam, roadmap.tasks, roadmap.loading, roadmap.error]);
  const handleToggleDone = async (task: RoadmapTask) => {
    await roadmap.toggleStatus(task.startup_task_id, "done");
  };

  const greeting = full_name?.trim() ? `Hola, ${full_name.trim().split(" ")[0]}` : "Buen día";
  // es-AR devuelve en minúscula ("domingo, 4 de octubre"): solo la primera letra va en mayúscula.
  const todayRaw = new Date().toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
  const today = todayRaw.charAt(0).toUpperCase() + todayRaw.slice(1);
  // Mes de referencia de los KPIs: el último mes cerrado, con el año si no es el corriente.
  const monthLabel = periodName(lastCompletePeriod(), new Date().getFullYear());

  // Guardas de rol: van después de todos los hooks (rules-of-hooks). Esperar
  // authLoading antes de evaluar el rol evita rebotes a /admin en una recarga.
  if (authLoading) return <LoadingState variant="fullScreen" />;
  // Sin sesión se va a login, nunca se rebota entre rutas.
  if (!user) return <LoginRedirect />;
  if (role !== "user") return <WrongRoleScreen area="startup" />;

  // role="user" sin startup: una sola pantalla (unirse con un código o con la invitación). Sin salida a medias.
  if (role === "user" && !company_id) {
    return (
      <AppLayout>
        <NoMembershipScreen role="user" email={email} />
      </AppLayout>
    );
  }

  const pageLoading = financial.loading || roadmap.loading;
  // La tarjeta de tareas siempre se ve (sin pendientes explica qué se verá); la de alertas se oculta sin contenido y entonces la de tareas ocupa todo el ancho.
  const tasksCard = true;
  const alertsCard = sources.loading || financial.loadingLogs || healthError || healthIssues.length > 0;
  const twoColumns = !!tasksCard && alertsCard;

  return (
    <AppLayout>
      <div className="page-container space-y-4">
        {/* Encabezado en una sola línea: lo principal de la pantalla es cómo está la startup y qué hacer ahora. */}
        <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <PageTitle>{greeting}</PageTitle>
          <p className="text-base text-text-secondary">{today}</p>
        </header>

        {company_id && <OnboardingRedirect companyId={company_id} isOwner={!!is_owner} />}

        {/* Los primeros pasos van arriba: en una cuenta nueva son lo primero que hay que hacer (ADR-0030). */}
        {company_id && valuesFailed && firstUse.valuesErrorStatus !== 401 && (
          <Card>
            <LoadError what="tus datos" status={firstUse.valuesErrorStatus} onRetry={firstUse.retryValues} bordered={false} className="p-0" />
          </Card>
        )}
        {company_id && !valuesFailed && (
          <FirstUseGuide
            companyId={company_id}
            isOwner={!!is_owner}
            alwaysVisible={!firstUse.loading && !hasData}
            writeBlocked={writeBlocked}
          />
        )}

        {!hasData ? null : pageLoading ? (
          <div className="space-y-4" role="status">
            <span className="sr-only">Cargando…</span>
            {Array.from({ length: 3 }).map((_, i) => (
              <Card key={i} aria-hidden="true">
                <div className="h-12 rounded-btn bg-pill-bg animate-pulse" />
              </Card>
            ))}
          </div>
        ) : financial.isError ? (
          // Sin las métricas no hay cifras confiables: se avisa en vez de armar un tablero vacío (AUD-166). Con 401 se va a /login.
          financial.errorStatus === 401 ? null : <LoadError what="tus métricas" status={financial.errorStatus} onRetry={financial.retry} />
        ) : (
          <div className="space-y-4">
            <CompanyHealthStrip
              metrics={financial.metrics}
              selectedIds={kpisLoading ? NO_KPI_IDS : kpiIds}
              values={kpiSeries}
              loading={kpisLoading || kpiValues.loading || companySettings.isLoading}
              monthLabel={monthLabel}
              saving={kpisSaving}
              kpisError={kpisError}
              isSaved={kpisSaved}
              onRetryKpis={retryKpis}
              onChangeSelected={handleChangeKpis}
              error={kpiValues.error}
              inputsError={financial.recordsFailed}
              currencies={financial.currencies}
              valuesByCurrency={financial.valuesByCurrency}
              onRetry={() => {
                kpiValues.retry();
                void financial.reload();
              }}
              writeBlocked={writeBlocked}
              showWriteBlockedNote={!guideShown}
              numberFormat={companySettings.settings?.number_format ?? null}
            />

            {/* Métricas que pide el fondo y todavía no ve (D214b): entre la franja y las tareas; durante la carga manda el esqueleto de la página. */}
            <FundRequirementsCard rows={financial.fundRequired} />

            <div className={`grid gap-4 items-stretch ${twoColumns ? "lg:grid-cols-2" : ""}`}>
              {roadmap.error ? (
                // Un fallo de carga no es "sin tareas".
                roadmap.errorStatus === 401 ? null : (
                  <Card>
                    <LoadError what="tus tareas" status={roadmap.errorStatus} onRetry={() => roadmap.retry()} bordered={false} className="p-0" />
                  </Card>
                )
              ) : (
                <ActionCenterSection tasks={roadmap.tasks} loading={roadmap.loading} onToggleDone={handleToggleDone} onOpenTask={(t) => setTaskParam(t.startup_task_id)} />
              )}
              <DataReadinessSection
                issues={healthIssues}
                loading={sources.loading || financial.loadingLogs}
                error={healthError}
                onRetry={() => setHealthAttempt((n) => n + 1)}
              />
            </div>
          </div>
        )}

        {company_id && hasData && <CompleteSettingsCard isOwner={!!is_owner} />}
        {company_id && hasData && !pageLoading && <ReportViewsSection isOwner={!!is_owner} writeBlocked={writeBlocked} />}
        {company_id && <MemberWelcomeCard kind="startup" />}
      </div>

      <RoadmapTaskDetailSheet
        task={openTask}
        onClose={() => setTaskParam("", { replace: true })}
        startupActions={{
          uploadLink: (t) => `/roadmap?task=${encodeURIComponent(t.startup_task_id)}`,
          writeBlockedReason: writeBlocked,
        }}
      />
    </AppLayout>
  );
}
