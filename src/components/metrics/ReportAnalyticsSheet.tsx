import { useEffect, useMemo, useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { LoadingState } from "@/components/LoadingState";
import { EmptyState } from "@/components/EmptyState";
import { BarChart3 } from "lucide-react";
import { Card, CardMessage, CardRow, CardRows, StatTile } from "@/components/ds";
import { LIST_REPORT_ANALYTICS_URL, type ReportAnalytics } from "@/lib/financialReports";
import type { Connection } from "@/lib/connections";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId: string | null;
  reportId: string | null;
  // ReportAnalyticsByFund solo trae fund_id (contrato 2026-09-11, sin
  // nombre) — se resuelve acá contra las conexiones ya cargadas por el
  // caller (counterpart_id de una conexión con counterpart_type "fund" es
  // el mismo id), nunca se inventa un nombre. Si un fondo se desconectó
  // después de que se registró la actividad, cae al fallback "Fondo
  // desconectado" en vez de mostrar el id crudo.
  connections?: Connection[];
  // Para que el vacío diga qué falta. sharedCount null = no se sabe (no se afirma nada).
  published?: boolean;
  sharedCount?: number | null;
  onGoToSend?: () => void;
};

function formatSeconds(s: number): string {
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
}

// Analítica real de lectura (contrato 2026-09-11) — reemplaza la vieja
// pregunta "¿lo revisó?" (sí/no) por algo accionable: cuántas veces lo
// abrió cada fondo, cuánto tiempo activo, y hasta dónde llegó (scroll_pct
// máximo), igual que un link de DocSend.
export function ReportAnalyticsSheet({ open, onOpenChange, companyId, reportId, connections = [], published = true, sharedCount = null, onGoToSend }: Props) {
  const [forbidden, setForbidden] = useState(false);
  const notSent = !published || sharedCount === 0;
  const [data, setData] = useState<ReportAnalytics | null>(null);
  const [loading, setLoading] = useState(false);
  // Un fallo al cargar no es "nadie lo abrió": se muestra como error, con reintento.
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const fundNameById = useMemo(
    () => Object.fromEntries(connections.filter((c) => c.counterpart_type === "fund").map((c) => [c.counterpart_id, c.counterpart_name])),
    [connections]
  );

  useEffect(() => {
    if (!open || !reportId || !companyId) return;
    setLoading(true);
    setData(null);
    setFailed(false);
    setForbidden(false);
    const params = new URLSearchParams({ company_id: companyId, report_id: reportId });
    fetch(`${LIST_REPORT_ANALYTICS_URL}?${params.toString()}`, { credentials: "include" })
      .then((res) => {
        if (res.status === 403) {
          setForbidden(true);
          return null;
        }
        if (!res.ok) throw new Error("analytics_failed");
        return res.json();
      })
      .then((d) => setData(d))
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, [open, reportId, companyId, attempt]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle>Actividad de este reporte</SheetTitle>
          <SheetDescription>Quién lo abrió, cuánto tiempo pasó y hasta dónde llegó.</SheetDescription>
        </SheetHeader>
        <div className="mt-6 space-y-6">
          {loading ? (
            <LoadingState />
          ) : failed ? (
            <CardMessage tone="error" onRetry={() => setAttempt((n) => n + 1)}>
              No pudimos cargar la actividad.
            </CardMessage>
          ) : forbidden ? (
            <EmptyState
              icon={BarChart3}
              title="No tienes acceso a esta actividad."
              description="Muestra quién del fondo abrió el reporte y cuánto leyó. Pídesela a quien administra tu startup."
            />
          ) : !data || ((data.by_fund ?? []).length === 0 && (data.by_person ?? []).length === 0 && (data.by_version ?? []).length === 0) ? (
            <EmptyState
              icon={BarChart3}
              title="Todavía no lo abrió nadie."
              description={
                notSent
                  ? `Aquí verás quién abrió el reporte y cuánto leyó, para saber cuándo hacer seguimiento. Primero ${published ? "compártelo" : "publícalo y compártelo"} con un fondo.`
                  : "Aquí verás quién abrió el reporte y cuánto leyó, para saber cuándo hacer seguimiento. La actividad aparecerá cuando un fondo lo abra."
              }
              action={notSent && onGoToSend ? { label: "Enviar al fondo", onClick: onGoToSend } : undefined}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3">
                <StatTile label="Aperturas totales" value={String(data.total_opens)} />
                <StatTile label="Tiempo activo total" value={formatSeconds(data.total_active_seconds)} />
              </div>

              {(data.by_version ?? []).length > 0 && (
                <Card titleAs="h3" title="Por versión publicada">
                  <CardRows>
                    {(data.by_version ?? []).map((v) => (
                      <CardRow key={v.version} className="justify-between text-base">
                        <span>Versión {v.version}</span>
                        <span className="shrink-0 text-xs text-text-secondary tabular-nums text-right">
                          {v.opens} apertura{v.opens === 1 ? "" : "s"} · {formatSeconds(v.total_active_seconds)}
                        </span>
                      </CardRow>
                    ))}
                  </CardRows>
                </Card>
              )}

              {(data.by_fund ?? []).length > 0 && (
                <Card titleAs="h3" title="Por fondo">
                  <CardRows>
                    {(data.by_fund ?? []).map((f) => (
                      <CardRow key={f.fund_id} className="flex-col !items-start gap-1 text-base">
                        <span className="min-w-0 break-words">{fundNameById[f.fund_id] ?? "Fondo desconectado"}</span>
                        <span className="text-xs text-text-secondary tabular-nums">
                          {f.opens} apertura{f.opens === 1 ? "" : "s"} · {formatSeconds(f.active_seconds)} · {f.max_scroll_pct}% visto
                        </span>
                      </CardRow>
                    ))}
                  </CardRows>
                </Card>
              )}

              {(data.by_person ?? []).length > 0 && (
                <Card titleAs="h3" title="Por persona">
                  <CardRows>
                    {(data.by_person ?? []).map((p) => (
                      <CardRow key={p.viewer_user_id} className="flex-col !items-start gap-1 text-base">
                        <span className="min-w-0 break-words">{p.viewer_name}</span>
                        <span className="text-xs text-text-secondary tabular-nums">
                          {p.opens} apertura{p.opens === 1 ? "" : "s"} · {formatSeconds(p.active_seconds)} · {p.max_scroll_pct}% visto
                        </span>
                      </CardRow>
                    ))}
                  </CardRows>
                </Card>
              )}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
