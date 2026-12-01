import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ActionLink, Button, Card, CardRow, CardRows } from "@/components/ds";
import { LoadError } from "@/components/LoadError";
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
export function ReportViewsSection({ isOwner = false, writeBlocked = null }: { isOwner?: boolean; writeBlocked?: string | null }) {
  const query = useQuery({ queryKey: ["report-views-summary"], queryFn: fetchSummary, retry: retryUnlessClientError });
  useUnauthorizedRedirect(errorStatus(query.error));

  const rows = (query.data?.reports ?? []).flatMap((r) => r.funds.map((f) => ({ report: r, fund: f })));
  const active = rows.filter((x) => x.fund.is_active);
  const past = rows.filter((x) => !x.fund.is_active);

  // Sin ningún envío no hay nada que mostrar ni accionar: el vacío ya lo cubre la guía de primer uso ("Compartirlo con su fondo").
  // Mientras carga tampoco se reserva espacio, para no empujar lo accionable del inicio.
  if (query.isLoading || (!query.isError && active.length === 0 && past.length === 0)) return null;

  return (
    <Card title="Reportes enviados y vistos por cada fondo">
      {query.isError ? (
        <LoadError what="los reportes enviados" status={errorStatus(query.error)} onRetry={() => void query.refetch()} bordered={false} className="p-0" />
      ) : (
        <>
          {active.length === 0 && (
            <>
              <p className="text-base text-text">Hoy no compartes ningún reporte con un fondo.</p>
              <p className="text-base text-text-secondary">
                Aquí verás qué fondos reciben tus reportes y si los abrieron, para saber cuándo hacer seguimiento.
              </p>
              {/* Compartir es una acción del dueño (D57). */}
              {writeBlocked ? (
                <p className="text-base text-text-secondary">{writeBlocked}</p>
              ) : isOwner ? (
                <div>
                  <Button asChild variant="secondary" size="sm">
                    <Link to="/reporting">Ir a Reporting</Link>
                  </Button>
                </div>
              ) : (
                <p className="text-base text-text-secondary">El dueño de tu startup puede compartir un reporte con un fondo.</p>
              )}
            </>
          )}
          {active.length > 0 && <CardRows aria-label="Reportes enviados">
            {active.map(({ report, fund }) => {
              const viewed = longDate(fund.last_viewed_at);
              const sent = longDate(fund.shared_at);
              return (
                <CardRow key={`${report.report_id}-${fund.connection_id}`} className="flex-wrap justify-between">
                  <div className="min-w-0">
                    <p className="text-base font-medium text-text">
                      <Link to={`/reporting/${report.report_id}`} className="hover:underline">{report.report_name}</Link>
                      <span className="text-text-secondary font-normal"> para {fund.fund_name}</span>
                    </p>
                    <p className="text-xs text-text-secondary">
                      {SHARE_MODE_LABEL[fund.mode]}
                      {sent ? ` · Enviado el ${sent}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="text-base text-text">
                      {viewed ? `Visto el ${viewed}${fund.opens > 1 ? ` (${fund.opens} aperturas)` : ""}` : "Sin abrir"}
                    </p>
                    {/* "Sin abrir" suma la única acción que ya existe: ir al reporte. */}
                    {!viewed && (
                      <ActionLink asChild>
                        <Link to={`/reporting/${report.report_id}`} aria-label={`Ver reporte ${report.report_name}`}>
                          Ver reporte
                        </Link>
                      </ActionLink>
                    )}
                  </div>
                </CardRow>
              );
            })}
          </CardRows>}
          {past.length > 0 && (
            <p className="text-xs text-text-secondary">
              {past.length} envío{past.length === 1 ? "" : "s"} anterior{past.length === 1 ? "" : "es"} ya no se comparte{past.length === 1 ? "" : "n"} con el fondo.
            </p>
          )}
          {query.data?.truncated && <p role="status" className="text-xs text-text-secondary">Se muestran los envíos más recientes. Hay más que no entraron en esta vista.</p>}
        </>
      )}
    </Card>
  );
}
