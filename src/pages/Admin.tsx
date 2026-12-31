import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { Link, useNavigate } from "react-router-dom";
import { activityLinkTarget } from "@/lib/adminActivityLink";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { LoadError } from "@/components/LoadError";
import { LoadingState } from "@/components/LoadingState";
import { useAuth } from "@/contexts/AuthContext";
import { API_BASE_URL } from "@/lib/apiConfig";
import { assertOk, errorStatus } from "@/lib/loadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { LIST_ALL_CONNECTIONS_URL, type AdminConnection } from "@/lib/connections";
import { normalizeReportStatusEntries } from "@/lib/reportStatus";
import { LIST_FINANCIAL_REPORT_STATUS_URL, currentPeriod, type ReportStatusEntry } from "@/lib/financialData";
import { formatPlanDate } from "@/lib/plans";
import { lastCompletePeriod, periodName, variationDelta } from "@/lib/variation";
import { Badge, Button, Card, CardMessage, CardRow, CardRows, InteractiveCard, StatTile } from "@/components/ds";
import { AlertTriangle, Download, FileBarChart } from "lucide-react";
import styles from "./Admin.module.css";

// Reemplaza la tabla duplicada de empresas que tenía esta pantalla antes de
// 2026-09-21 (Fase 9 del plan de Admin) — ese listado ya vive, completo y
// con acciones reales, en AdminCompanies.tsx. InviteSection (el link crudo
// sin vencimiento) también se retira acá: AdminUsers.tsx ya tiene el flujo
// correcto ("Generar link de invitación", con expires_at real).
const LIST_PLATFORM_KPIS_URL = `${API_BASE_URL}/list-platform-kpis`;
const LIST_GLOBAL_ACTIVITY_URL = `${API_BASE_URL}/list-global-activity`;

type PlatformKpis = {
  counts: { active_companies: number; active_funds: number; active_users: number };
  deltas: { active_companies: number | null; active_funds: number | null; active_users: number | null };
  compared_to_date: string | null;
};

type GlobalActivityEvent = {
  event_id: string;
  type: string;
  occurred_at: string;
  org_id: string;
  org_name: string;
  org_type: "company" | "fund" | null;
  summary: string;
};

function daysAgo(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

// El servidor compara contra el último corte diario anterior, no contra el mes: el texto dice contra qué fecha (ADM-16).
function deltaText(value: number | null, comparedToDate: string | null): string {
  const date = formatPlanDate(comparedToDate);
  if (value === null || !date) return variationDelta(null, null).text;
  if (value === 0) return variationDelta(0, `desde el ${date}`).text;
  return `${value > 0 ? "+" : ""}${value} desde el ${date}`;
}

/** Importaciones con errores de un período (el período es el mes de los datos, no el día en que se cargaron). */
async function fetchImportErrors(period: string) {
  const res = await fetch(`${LIST_FINANCIAL_REPORT_STATUS_URL}?period=${period}`, { credentials: "include" });
  assertOk(res);
  const data = await res.json();
  const list: ReportStatusEntry[] = Array.isArray(data?.statuses) ? normalizeReportStatusEntries<ReportStatusEntry>(data.statuses) : [];
  return list.filter((s) => s.status === "with_errors").map((s) => ({ ...s, period }));
}

// Las cifras de las tarjetas quedan a la misma altura aunque el texto de una ocupe más líneas que el de otra.
const KPI_ALIGN = "[&_[data-figure]]:self-start";

export default function Admin() {
  const { isAdmin, loading } = useAuth();
  const navigate = useNavigate();

  const { data: kpis, isLoading: kpisLoading, error: kpisError, refetch: refetchKpis } = useQuery({
    queryKey: ["admin-platform-kpis"],
    queryFn: async () => {
      const res = await fetch(LIST_PLATFORM_KPIS_URL, { credentials: "include" });
      assertOk(res);
      return (await res.json()) as PlatformKpis;
    },
    enabled: isAdmin,
  });

  const { data: activity = [], isLoading: activityLoading, isError: activityError, error: activityFailure, refetch: refetchActivity } = useQuery({
    queryKey: ["admin-global-activity"],
    queryFn: async () => {
      const res = await fetch(`${LIST_GLOBAL_ACTIVITY_URL}?page_size=8`, { credentials: "include" });
      assertOk(res);
      const data = await res.json();
      return Array.isArray(data?.events) ? (data.events as GlobalActivityEvent[]) : [];
    },
    enabled: isAdmin,
  });

  // "Necesita atención" — 2 señales reales, sin inventar una tercera que no
  // se pueda respaldar con datos (ver plan: "sin actividad reciente" se
  // dejó afuera a propósito, no hay endpoint de "última actividad por org"
  // todavía).
  // El último mes cerrado, como el resto de la plataforma (ADM-05). El mes en curso se revisa además: una carga que falló
  // hoy sobre ese mes también hay que destrabarla. Cada fila dice su mes.
  const closedPeriod = lastCompletePeriod();
  const openPeriod = currentPeriod();
  const closedErrors = useQuery({
    queryKey: ["admin-financial-errors", closedPeriod],
    queryFn: () => fetchImportErrors(closedPeriod),
    enabled: isAdmin,
  });
  const openErrors = useQuery({
    queryKey: ["admin-financial-errors", openPeriod],
    queryFn: () => fetchImportErrors(openPeriod),
    enabled: isAdmin,
  });
  const erroredCompanies = [...(closedErrors.data ?? []), ...(openErrors.data ?? [])];
  const erroredError = closedErrors.isError || openErrors.isError;
  const monthName = (period: string) => periodName(period, new Date().getFullYear());

  const { data: pendingConnections, isError: connectionsError, error: connectionsFailure, refetch: refetchConnections } = useQuery({
    queryKey: ["admin-all-connections-pending"],
    queryFn: async () => {
      const res = await fetch(`${LIST_ALL_CONNECTIONS_URL}?status=pending`, { credentials: "include" });
      assertOk(res);
      const data = await res.json();
      return Array.isArray(data?.connections) ? (data.connections as AdminConnection[]) : [];
    },
    enabled: isAdmin,
  });
  // Un dato que no cargó no es un cero: sin respuesta, la cifra es "Sin dato".
  const connections = pendingConnections ?? [];
  const pendingText = pendingConnections ? String(pendingConnections.length) : "Sin dato";
  const attentionError = erroredError || connectionsError;
  // Sesión vencida en cualquiera de las lecturas: a /login conservando el destino (un "Reintentar" seguiría fallando).
  useUnauthorizedRedirect(
    errorStatus(kpisError) ??
      errorStatus(activityFailure) ??
      errorStatus(closedErrors.error) ??
      errorStatus(openErrors.error) ??
      errorStatus(connectionsFailure)
  );
  // El aviso de error parcial dice qué quedó sin revisar, con su mes: lo demás de la tarjeta sí está al día.
  const failedMonths = [closedErrors.isError ? monthName(closedPeriod) : null, openErrors.isError ? monthName(openPeriod) : null].filter(Boolean);
  const unchecked = [
    failedMonths.length > 0 ? `las importaciones de ${failedMonths.join(" y de ")}` : null,
    connectionsError ? "las conexiones pendientes" : null,
  ]
    .filter(Boolean)
    .join(" ni ");
  const stalePending = connections.filter((c) => daysAgo(c.created_at) >= 7);

  const exportCsv = () => {
    if (!kpis) return;
    const lines = [
      "métrica,valor",
      `Startups activas (sin cuentas demo),${kpis.counts.active_companies}`,
      `Fondos activos (sin cuentas demo),${kpis.counts.active_funds}`,
      `Usuarios activos (incluye admins, sin usuarios de cuentas demo),${kpis.counts.active_users}`,
      `Conexiones pendientes,${pendingText}`,
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ecosistema-cloudvalley-${currentPeriod()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  return (
    <AppLayout>
      <div className="page-container space-y-6">
        <PageHeader
          title="Ecosistema CloudValley"
          subtitle="Salud agregada de la plataforma."
          action={
            <Button variant="secondary" onClick={exportCsv} disabled={!kpis}>
              <Download aria-hidden="true" /> Exportar CSV
            </Button>
          }
        />

        {kpisLoading ? (
          <LoadingState variant="centered" className="py-8" />
        ) : !kpis ? (
          <LoadError what="los indicadores" status={errorStatus(kpisError)} onRetry={() => void refetchKpis()} forbiddenHint="Solo un admin puede verlos." />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatTile
              label="Startups activas"
              value={String(kpis.counts.active_companies)}
              delta={{ text: deltaText(kpis.deltas.active_companies, kpis.compared_to_date) }}
              context="No incluye cuentas demo. No mide uso."
              className={KPI_ALIGN}
              onOpen={() => navigate("/admin/companies?status=active")}
            />
            <StatTile
              label="Fondos activos"
              value={String(kpis.counts.active_funds)}
              delta={{ text: deltaText(kpis.deltas.active_funds, kpis.compared_to_date) }}
              context="No incluye cuentas demo. No mide uso."
              className={KPI_ALIGN}
              onOpen={() => navigate("/admin/funds?status=active")}
            />
            <StatTile
              label="Usuarios activos"
              value={String(kpis.counts.active_users)}
              delta={{ text: deltaText(kpis.deltas.active_users, kpis.compared_to_date) }}
              context="Incluye admins. No incluye usuarios de cuentas demo, que la lista sí muestra. No mide uso."
              className={KPI_ALIGN}
              onOpen={() => navigate("/admin/users?status=active")}
            />
            <StatTile
              label="Conexiones pendientes"
              value={pendingConnections ? pendingText : null}
              delta={{ text: stalePending.length > 0 ? `${stalePending.length} hace más de 7 días` : "Ninguna hace más de 7 días" }}
              context="Solicitudes sin resolver."
              onOpen={() => navigate("/admin/connections")}
              className={KPI_ALIGN}
            />
          </div>
        )}

        <div className="grid lg:grid-cols-2 gap-4">
          <Card
            title={
              <span className="flex items-center gap-2">
                <AlertTriangle className={styles.titleIcon} aria-hidden="true" /> Necesita atención
              </span>
            }
          >
            {attentionError && (
              <CardMessage
                tone="error"
                onRetry={() => {
                  if (closedErrors.isError) void closedErrors.refetch();
                  if (openErrors.isError) void openErrors.refetch();
                  if (connectionsError) void refetchConnections();
                }}
                retryLabel="Reintentar carga"
              >
                No pudimos revisar {unchecked}.
              </CardMessage>
            )}
            {erroredCompanies.length === 0 && stalePending.length === 0 ? (
              !attentionError && (
                <CardMessage tone="empty">
                  Nada necesita atención ahora. Aquí verás importaciones financieras con errores de {monthName(closedPeriod)} o de {monthName(openPeriod)} y
                  conexiones pendientes hace 7 días o más, para destrabarlas.
                </CardMessage>
              )
            ) : (
              <CardRows>
                {erroredCompanies.slice(0, 5).map((s) => (
                  <CardRow key={`${s.company_id}_${s.period}`}>
                    <Link
                      to={`/admin/financial-data?company=${encodeURIComponent(s.company_id)}&period=${s.period}`}
                      className="hit-target w-full flex items-center justify-between gap-3 text-base hover:underline"
                    >
                      <span className="min-w-0 break-words">{s.company_name}: revisa el import financiero de {monthName(s.period)}</span>
                      <Badge variant="danger" className="shrink-0">Con errores</Badge>
                    </Link>
                  </CardRow>
                ))}
                {stalePending.slice(0, 5).map((c) => (
                  <CardRow key={c.connection_id}>
                    <Link to="/admin/connections" className="hit-target w-full flex items-center justify-between gap-3 text-base hover:underline">
                      <span className="min-w-0 break-words">{c.company_name} pidió conectar con {c.fund_name}</span>
                      <Badge variant="warning" className="shrink-0">Hace {daysAgo(c.created_at)} días</Badge>
                    </Link>
                  </CardRow>
                ))}
              </CardRows>
            )}
          </Card>

          <Card
            title={
              <span className="flex items-center gap-2">
                <FileBarChart className={styles.titleIcon} aria-hidden="true" /> Actividad reciente
              </span>
            }
          >
            {activityLoading ? (
              <LoadingState variant="inline" />
            ) : activityError ? (
              <CardMessage tone="error" onRetry={() => void refetchActivity()} retryLabel="Reintentar carga">
                No pudimos cargar la actividad reciente.
              </CardMessage>
            ) : activity.length === 0 ? (
              <CardMessage tone="empty">
                Todavía no hay actividad. Aquí verás los movimientos de startups y fondos para seguir lo que pasa en la plataforma. Aparecerán cuando haya el primero.
              </CardMessage>
            ) : (
              <CardRows>
                {activity.map((e) => {
                  const target = activityLinkTarget(e);
                  const content = (
                    <>
                      <span className="min-w-0 break-words">{e.summary}</span>
                      <span className="text-xs text-text-secondary shrink-0">
                        {new Date(e.occurred_at).toLocaleDateString("es-AR", { day: "2-digit", month: "short" })}
                      </span>
                    </>
                  );
                  return (
                    <CardRow key={e.event_id}>
                      {target ? (
                        <Link to={target} className="hit-target w-full flex items-center justify-between gap-3 text-base hover:underline">
                          {content}
                        </Link>
                      ) : (
                        <div className="w-full flex items-center justify-between gap-3 text-base">{content}</div>
                      )}
                    </CardRow>
                  );
                })}
              </CardRows>
            )}
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
