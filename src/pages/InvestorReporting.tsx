import { useState } from "react";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { NoMembershipScreen, NoMembershipBanner } from "@/components/NoMembershipScreen";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { PeriodSelect } from "@/components/metrics/PeriodSelect";
import { ReportingStatusPill } from "@/components/investor/ReportingStatusPill";
import { SegmentFilterSelect } from "@/components/investor/SegmentFilterSelect";
import { useReportingStatus } from "@/hooks/useReportingStatus";
import { useSegmentFilter } from "@/hooks/useSegmentFilter";
import { toPeriodString } from "@/lib/metricPeriod";
import { FileBarChart } from "lucide-react";

// Vista portfolio-wide: quién reportó, quién no, qué falta — responde de un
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
        <div className="max-w-6xl mx-auto px-8 py-12">
          <NoMembershipBanner role="investor" onOpen={() => setReopen(true)} />
          <EmptyState icon={FileBarChart} title="Todavía no hay nada para mostrar." description="Vas a ver el reporting de tu portfolio apenas te unas a un fondo." />
        </div>
      </AppLayout>
    );
  }

  const companies = portfolio_company_ids.map((id, i) => ({ id, name: portfolio_company_names[i] ?? "Sin dato" }));
  return <InvestorReportingContent companies={companies} />;
}

function InvestorReportingContent({ companies }: { companies: { id: string; name: string }[] }) {
  const navigate = useNavigate();
  const now = new Date();
  const [period, setPeriod] = useState({ month: now.getMonth() + 1, year: now.getFullYear() });
  const periodString = toPeriodString(period.month, period.year);
  const { segments, selectedSegmentId, setSelectedSegmentId, filteredCompanies } = useSegmentFilter(companies);

  const { rows, loading } = useReportingStatus(periodString, filteredCompanies.map((c) => c.id), selectedSegmentId);
  const rowByCompany = new Map(rows.map((r) => [r.company_id, r]));

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto px-8 py-12 space-y-6">
        <PageHeader
          title="Reporting"
          subtitle="Quién reportó, quién no, y qué falta"
          action={
            <>
              <SegmentFilterSelect segments={segments} value={selectedSegmentId} onChange={setSelectedSegmentId} />
              <PeriodSelect period={period} onChange={setPeriod} />
            </>
          }
        />

        {companies.length === 0 ? (
          <EmptyState
            icon={FileBarChart}
            title="Tu fondo todavía no tiene startups conectadas."
            description="Las conexiones con startups se gestionan desde Conexiones."
          />
        ) : filteredCompanies.length === 0 ? (
          <EmptyState
            icon={FileBarChart}
            title="Ninguna startup de este segmento."
            description="Elige otro segmento o vuelve a Todos los segmentos."
          />
        ) : loading ? (
          <LoadingState variant="centered" className="py-16" />
        ) : (
          <div className="border border-border rounded-lg divide-y divide-border">
            {filteredCompanies.map((c) => {
              const row = rowByCompany.get(c.id);
              return (
                <div key={c.id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => navigate(`/companies/${c.id}?tab=updates`)}
                    className="text-sm font-medium text-foreground hover:underline text-left flex-1 min-w-0"
                  >
                    {c.name}
                  </button>
                  <div className="flex items-center gap-3 shrink-0">
                    <ReportingStatusPill status={row?.status ?? "missing_data"} />
                    <span className="text-xs text-muted-foreground w-16 text-right tabular-nums">
                      {row?.updated_at ? new Date(row.updated_at).toLocaleDateString("es-AR", { day: "2-digit", month: "short" }) : "Sin dato"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
