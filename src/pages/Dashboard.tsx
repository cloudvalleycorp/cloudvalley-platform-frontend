import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { NoMembershipScreen, NoMembershipBanner } from "@/components/NoMembershipScreen";
import { useAuth } from "@/contexts/AuthContext";
import { useFinancialMetrics } from "@/hooks/useFinancialMetrics";
import { useRoadmap } from "@/hooks/useRoadmap";
import { useSheetsSources } from "@/hooks/useSheetsSources";
import { useEvaluatedMetrics } from "@/hooks/useEvaluatedMetrics";
import { collectDataHealthIssues } from "@/lib/dataHealthIssues";
import { LIST_DATA_HEALTH_ISSUES_URL, type DataHealthIssue } from "@/lib/metricIntelligence";
import { periodRange } from "@/lib/metricPeriod";
import { DashboardKpiError, defaultDashboardKpiIds, type KpiSaveOutcome } from "@/lib/dashboardKpis";
import { useDashboardKpis } from "@/hooks/useDashboardKpis";
import type { RoadmapTask } from "@/lib/roadmap";

import { CompanyHealthStrip } from "@/components/dashboard/CompanyHealthStrip";
import { ReportViewsSection } from "@/components/dashboard/ReportViewsSection";
import { ActionCenterSection } from "@/components/dashboard/ActionCenterSection";
import { DataReadinessSection } from "@/components/dashboard/DataReadinessSection";
import { FirstUseGuide } from "@/components/dashboard/FirstUseGuide";
import { CompleteSettingsCard } from "@/components/dashboard/CompleteSettingsCard";
import { MemberWelcomeCard } from "@/components/onboarding/MemberWelcomeCard";
import { OnboardingRedirect } from "@/components/dashboard/OnboardingRedirect";
import { planContactMailto } from "@/lib/plans";
import { EmptyState } from "@/components/EmptyState";
import { Building2 } from "lucide-react";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { LoadingState } from "@/components/LoadingState";
import { Button } from "@/components/ui/button";
import { CreateOwnOrganization, RegistrationClosedNote, useCanCreateOwn } from "@/components/onboarding/CreateOwnOrganization";

// Arreglo estable: un [] nuevo en cada render reiniciaría el borrador del selector
// de KPIs mientras está abierto.
const NO_KPI_IDS: string[] = [];

export default function Dashboard() {
  // user.id NO es el id real del usuario (alias legacy a company_id, ver
  // AuthContext.tsx) — para comparar "es mi propia tarea" hace falta user_id.
  const { role, company_id, email, full_name, loading: authLoading, user, is_owner } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const canCreateStartup = useCanCreateOwn("user") !== null;

  useEffect(() => {
    if (searchParams.get("message") === "email_updated") {
      toast.success("Tu correo fue actualizado correctamente");
      const next = new URLSearchParams(searchParams);
      next.delete("message");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const [dismissed, setDismissed] = useState(false);
  const [reopenNoMembership, setReopenNoMembership] = useState(false);
  // "Unirme con un código" desde el Asistente o "Tu plan" (D108): reabre la pantalla sin organización en el modo código.
  const wantsJoin = searchParams.get("unirme") === "1";
  useEffect(() => {
    if (wantsJoin) setReopenNoMembership(true);
  }, [wantsJoin]);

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
  const sources = useSheetsSources(company_id ?? null, !!is_owner);

  // KPIs elegidos por la startup, guardados en el backend. Sin selección
  // guardada se usa el default. Mientras carga no se evalúa nada, así no se
  // calcula el default para después reemplazarlo.
  const defaultKpiIds = useMemo(() => defaultDashboardKpiIds(financial.metrics), [financial.metrics]);
  const kpisCompanyId = role === "user" ? company_id ?? null : null;
  const { kpiIds, loading: kpisLoading, saving: kpisSaving, saveKpis } = useDashboardKpis(kpisCompanyId, defaultKpiIds);
  const kpiValues = useEvaluatedMetrics(company_id ?? null, kpisLoading ? NO_KPI_IDS : kpiIds, periodSpec, "actual");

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
  useEffect(() => {
    // Solo el dueño lee la salud de los datos: a un miembro el servidor le responde 403.
    if (!company_id || !is_owner) return;
    fetch(`${LIST_DATA_HEALTH_ISSUES_URL}?company_id=${encodeURIComponent(company_id)}`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : { issues: [] }))
      .then((data) => setBackendHealthIssues(Array.isArray(data?.issues) ? data.issues : []))
      .catch(() => setBackendHealthIssues([]));
  }, [company_id, is_owner]);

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
  const handleToggleDone = async (task: RoadmapTask) => {
    await roadmap.toggleStatus(task.startup_task_id, "done");
  };

  const greeting = full_name?.trim() ? `Hola, ${full_name.trim().split(" ")[0]}` : "Buen día";
  // es-AR devuelve en minúscula ("domingo, 4 de octubre"): solo la primera letra va en mayúscula.
  const todayRaw = new Date().toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
  const today = todayRaw.charAt(0).toUpperCase() + todayRaw.slice(1);
  const monthLabel = new Date().toLocaleDateString("es-AR", { month: "long" });

  // Guardas de rol: van después de todos los hooks (rules-of-hooks). Esperar
  // authLoading antes de evaluar el rol evita rebotes a /admin en una recarga.
  if (authLoading) return <LoadingState variant="fullScreen" />;
  // Sin sesión se va a login, nunca se rebota entre rutas.
  if (!user) return <LoginRedirect />;
  if (role !== "user") return <WrongRoleScreen area="startup" />;

  // role="user" sin company asignada: flujo "sin empresa" o banner persistente.
  if (role === "user" && !company_id) {
    if (!dismissed || reopenNoMembership) {
      return (
        <AppLayout>
          <NoMembershipScreen
            role="user"
            email={email}
            onDismiss={() => {
              setDismissed(true);
              setReopenNoMembership(false);
            }}
          />
        </AppLayout>
      );
    }
    return (
      <AppLayout>
        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12">
          <NoMembershipBanner role="user" onOpen={() => setReopenNoMembership(true)} />
          <div className="border border-border rounded-lg bg-card">
            <EmptyState
              bordered={false}
              icon={Building2}
              title="Todavía no tienes una startup en CloudValley"
              description={
                canCreateStartup
                  ? "Si ya tienes un código, úsalo para unirte a una startup. Si no, puedes crear la tuya desde aquí."
                  : "Si ya tienes un código, úsalo para unirte a una startup. El registro está cerrado por ahora: escríbenos si necesitas ayuda."
              }
              className="pb-4"
            />
            {/* Unirme a una startup existente va primero; crear una nueva, después (spec 6.4). */}
            <div className="flex flex-wrap items-center justify-center gap-2 px-6 pb-8">
              <Button className="min-h-11" onClick={() => setReopenNoMembership(true)}>
                Unirme a una startup
              </Button>
              <CreateOwnOrganization role="user" />
              <Button asChild variant="outline" className="min-h-11">
                <a href={planContactMailto("Alta de startup en CloudValley")}>Hablar con el equipo</a>
              </Button>
            </div>
            {!canCreateStartup && (
              <div className="px-6 pb-8 text-center -mt-4">
                <RegistrationClosedNote role="user" />
              </div>
            )}
          </div>
        </div>
      </AppLayout>
    );
  }

  const pageLoading = financial.loading || roadmap.loading;

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-12 space-y-6">
        <PageHeader size="compact" title={greeting} subtitle={today} className="mb-0" />

        {company_id && <OnboardingRedirect companyId={company_id} isOwner={!!is_owner} />}
        {company_id && <MemberWelcomeCard kind="startup" />}
        {company_id && <CompleteSettingsCard isOwner={!!is_owner} />}
        {company_id && <FirstUseGuide companyId={company_id} isOwner={!!is_owner} />}

        {pageLoading ? (
          <div className="space-y-6" aria-hidden="true">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="border border-border rounded-lg h-40 bg-surface/40 animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            <CompanyHealthStrip
              metrics={financial.metrics}
              selectedIds={kpisLoading ? NO_KPI_IDS : kpiIds}
              values={kpiValues.values}
              loading={kpisLoading || kpiValues.loading}
              monthLabel={monthLabel}
              saving={kpisSaving}
              onChangeSelected={handleChangeKpis}
            />

            <div className="grid lg:grid-cols-2 gap-6 items-start">
              {roadmap.error ? (
                // Un fallo de carga no es "sin tareas".
                roadmap.errorStatus === 401 ? null : <LoadError what="tus tareas" status={roadmap.errorStatus} onRetry={() => roadmap.retry()} />
              ) : (
                <ActionCenterSection tasks={roadmap.tasks} loading={roadmap.loading} onToggleDone={handleToggleDone} />
              )}
              <DataReadinessSection issues={healthIssues} loading={sources.loading || financial.loadingLogs} />
            </div>

            {company_id && <ReportViewsSection />}
          </>
        )}
      </div>
    </AppLayout>
  );
}
