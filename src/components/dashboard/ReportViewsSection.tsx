import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { SectionCard } from "@/components/SectionCard";
import { EmptyState } from "@/components/EmptyState";
import { LoadError } from "@/components/LoadError";
import { SkeletonSection } from "@/components/SkeletonSection";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { LIST_REPORT_VIEWS_SUMMARY_URL, SHARE_MODE_LABEL, type ReportViewsSummary } from "@/lib/financialReports";
import { HttpError, errorStatus, retryUnlessClientError } from "@/lib/loadError";

function longDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
}

async function fetchSummary(): Promise<ReportViewsSummary> {
  const res = await fetch(LIST_REPORT_VIEWS_SUMMARY_URL, { credentials: "include" });
  if (!res.ok) throw new HttpError(res.status);
  const data = await res.json();
  return { reports: Array.isArray(data?.reports) ? data.reports : [], truncated: data?.truncated === true };
}

/**
 * Reportes enviados y vistos por cada fondo (D96 F.3). Por fondo: modo, fecha de envío y si lo abrió.
 * El servidor nunca informa qué persona del fondo lo abrió, y acá tampoco se muestra.
 */
export function ReportViewsSection() {
  const navigate = useNavigate();
  const query = useQuery({ queryKey: ["report-views-summary"], queryFn: fetchSummary, retry: retryUnlessClientError });
  useUnauthorizedRedirect(errorStatus(query.error));

  const rows = (query.data?.reports ?? []).flatMap((r) => r.funds.map((f) => ({ report: r, fund: f })));
  const active = rows.filter((x) => x.fund.is_active);
  const past = rows.filter((x) => !x.fund.is_active);

  return (
    <SectionCard padding="sm" title="Reportes enviados y vistos por cada fondo">
      {query.isLoading ? (
        <SkeletonSection rows={3} columns={3} />
      ) : query.isError ? (
        <LoadError what="los reportes enviados" status={errorStatus(query.error)} onRetry={() => void query.refetch()} bordered={false} className="p-4" />
      ) : active.length === 0 && past.length === 0 ? (
        <EmptyState
          bordered={false}
          icon={Send}
          title="Todavía no se envió ningún Reporte a un fondo."
          description="Al compartir un Reporte con un fondo conectado, acá se ve si lo abrió."
          action={{ label: "Ir a Reporting", onClick: () => navigate("/reporting"), className: "min-h-11" }}
          className="p-6"
        />
      ) : (
        <div className="space-y-4">
          <ul className="divide-y divide-border" aria-label="Reportes enviados">
            {active.map(({ report, fund }) => {
              const viewed = longDate(fund.last_viewed_at);
              const sent = longDate(fund.shared_at);
              return (
                <li key={`${report.report_id}-${fund.connection_id}`} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      <Link to={`/reporting/${report.report_id}`} className="hover:underline">{report.report_name}</Link>
                      <span className="text-muted-foreground font-normal"> para {fund.fund_name}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {SHARE_MODE_LABEL[fund.mode]}
                      {sent ? ` · Enviado el ${sent}` : ""}
                    </p>
                  </div>
                  <p className="text-sm text-foreground shrink-0">
                    {viewed ? `Visto el ${viewed}${fund.opens > 1 ? ` (${fund.opens} aperturas)` : ""}` : "Sin abrir"}
                  </p>
                </li>
              );
            })}
          </ul>
          {past.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {past.length} envío{past.length === 1 ? "" : "s"} anterior{past.length === 1 ? "" : "es"} ya no se comparte{past.length === 1 ? "" : "n"} con el fondo.
            </p>
          )}
          {query.data?.truncated && <p role="status" className="text-xs text-muted-foreground">Se muestran los envíos más recientes. Hay más que no entraron en esta vista.</p>}
        </div>
      )}
    </SectionCard>
  );
}
