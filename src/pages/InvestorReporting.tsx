import { useState } from "react";
import { originState } from "@/lib/navigation";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { NoMembershipScreen, NoMembershipBanner } from "@/components/NoMembershipScreen";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { LoadError } from "@/components/LoadError";
import { NoStartupsEmpty } from "@/components/investor/NoStartupsEmpty";
import { LoadingState } from "@/components/LoadingState";
import { PeriodSelect } from "@/components/metrics/PeriodSelect";
import { ReportingStatusPill } from "@/components/investor/ReportingStatusPill";
import { SegmentFilterSelect } from "@/components/investor/SegmentFilterSelect";
import { useReportingStatus } from "@/hooks/useReportingStatus";
import { useSegmentFilter } from "@/hooks/useSegmentFilter";
import { toPeriodString } from "@/lib/metricPeriod";
import { lastCompletePeriod } from "@/lib/variation";
import { FileBarChart } from "lucide-react";
import { ActionLink, Card, CardRow, CardRows } from "@/components/ds";

// Vista portfolio-wide: quién reportó y quién no — responde de un
// vistazo lo que hoy solo se ve entrando a cada empresa una por una. La
// pestaña "Updates" del Company Workspace (InvestorCompany.tsx) muestra el
// contenido real de un reporte puntual; esta pantalla es la vista agregada
// que lleva ahí.
export default function InvestorReporting() {
  const { user, loading, role, fund_id, portfolio_company_ids, portfolio_company_names, email } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [reopen, setReopen] = useState(false);

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return null;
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
          <EmptyState icon={FileBarChart} title="Todavía no formas parte de un fondo." description="Aquí verás qué startups de tu portfolio reportaron y cuáles faltan, para saber a quién hacer seguimiento. Para unirte, usa Configurar ahora, arriba." />
        </div>
      </AppLayout>
    );
  }

  const companies = portfolio_company_ids.map((id, i) => ({ id, name: portfolio_company_names[i] ?? "Sin dato" }));
  return <InvestorReportingContent companies={companies} />;
}

function InvestorReportingContent({ companies }: { companies: { id: string; name: string }[] }) {
  const navigate = useNavigate();
  const location = useLocation();
  // Como Portfolio y Overview: arranca en el último mes completo, no en el mes en curso (parcial).
  const [period, setPeriod] = useState(() => {
    const [year, month] = lastCompletePeriod().split("-").map(Number);
    return { month, year };
  });
  const periodString = toPeriodString(period.month, period.year);
  const { segments, segmentsFailed, retrySegments, selectedSegmentId, setSelectedSegmentId, filteredCompanies } = useSegmentFilter(companies);

  const { rows, loading, isError, errorStatus, reload } = useReportingStatus(periodString, filteredCompanies.map((c) => c.id), selectedSegmentId);
  const rowByCompany = new Map(rows.map((r) => [r.company_id, r]));

  return (
    <AppLayout>
      <div className="page-container space-y-6">
        <PageHeader
          title="Reporting"
          subtitle="Quién reportó y quién no"
          action={
            <>
              <SegmentFilterSelect failed={segmentsFailed} onRetry={retrySegments} segments={segments} value={selectedSegmentId} onChange={setSelectedSegmentId} />
              <PeriodSelect period={period} onChange={setPeriod} />
            </>
          }
        />

        <p className="text-xs text-text-secondary">
          Leído: alguien de tu fondo recorrió el Update completo. Vuelve a Sin leer cuando la startup comparte una versión nueva.
        </p>

        {companies.length === 0 ? (
          // Vacío compartido de las pantallas del fondo: texto y botón según dueño o miembro.
          <NoStartupsEmpty icon={FileBarChart} />
        ) : filteredCompanies.length === 0 ? (
          <Card>
            <EmptyState
              bordered={false}
              icon={FileBarChart}
              title="Ninguna startup en este segmento."
              description="Aquí verás quién reportó entre las startups del segmento elegido. Quita el filtro para ver todo tu portfolio."
              action={{ label: "Ver todas las startups", onClick: () => setSelectedSegmentId(undefined) }}
            />
          </Card>
        ) : loading ? (
          <LoadingState variant="centered" className="py-12" />
        ) : isError ? (
          errorStatus === 401 ? null : (
            <LoadError what="el estado de los reportes" status={errorStatus} onRetry={reload} forbiddenHint="Pídele acceso al dueño de tu fondo." />
          )
        ) : (
          <Card>
            <CardRows>
              {filteredCompanies.map((c) => {
                const row = rowByCompany.get(c.id);
                return (
                  <CardRow key={c.id}>
                    <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <ActionLink asChild>
                          <button type="button" onClick={() => navigate(`/companies/${c.id}?tab=updates`, { state: originState(location) })} className="text-left">
                            {c.name}
                          </button>
                        </ActionLink>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <ReportingStatusPill status={row?.status ?? "missing_data"} />
                        <span className="text-xs text-text-secondary text-right tabular-nums">
                          {row?.updated_at ? new Date(row.updated_at).toLocaleDateString("es-AR", { day: "2-digit", month: "short" }) : "Sin update"}
                        </span>
                      </div>
                    </div>
                  </CardRow>
                );
              })}
            </CardRows>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
