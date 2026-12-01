import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { Link, Navigate } from "react-router-dom";
import { activityLinkTarget } from "@/lib/adminActivityLink";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { useAuth } from "@/contexts/AuthContext";
import { API_BASE_URL } from "@/lib/apiConfig";
import { LIST_ALL_CONNECTIONS_URL, type AdminConnection } from "@/lib/connections";
import { LIST_FINANCIAL_REPORT_STATUS_URL, currentPeriod, type ReportStatusEntry } from "@/lib/financialData";
import { Badge, Button, Card, CardMessage, CardRow, CardRows, InteractiveCard, StatTile } from "@/components/ds";
import { AlertTriangle, Compass, Download, FileBarChart } from "lucide-react";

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

function deltaText(value: number | null): string {
  if (value === null) return "Sin comparación todavía";
  if (value === 0) return "Sin cambios";
  return `${value > 0 ? "+" : ""}${value} este mes`;
}

export default function Admin() {
  const { isAdmin, loading } = useAuth();

  const { data: kpis, isLoading: kpisLoading, refetch: refetchKpis } = useQuery({
    queryKey: ["admin-platform-kpis"],
    queryFn: async () => {
      const res = await fetch(LIST_PLATFORM_KPIS_URL, { credentials: "include" });
      if (!res.ok) return null;
      return (await res.json()) as PlatformKpis;
    },
    enabled: isAdmin,
  });

  const { data: activity = [], isLoading: activityLoading, isError: activityError, refetch: refetchActivity } = useQuery({
    queryKey: ["admin-global-activity"],
    queryFn: async () => {
      const res = await fetch(`${LIST_GLOBAL_ACTIVITY_URL}?page_size=8`, { credentials: "include" });
      if (!res.ok) throw new Error("No se pudo cargar la actividad");
      const data = await res.json();
      return Array.isArray(data?.events) ? (data.events as GlobalActivityEvent[]) : [];
    },
    enabled: isAdmin,
  });

  // "Necesita atención" — 2 señales reales, sin inventar una tercera que no
  // se pueda respaldar con datos (ver plan: "sin actividad reciente" se
  // dejó afuera a propósito, no hay endpoint de "última actividad por org"
  // todavía).
  const { data: erroredCompanies = [], isError: erroredError, refetch: refetchErrored } = useQuery({
    queryKey: ["admin-financial-errors", currentPeriod()],
    queryFn: async () => {
      const res = await fetch(`${LIST_FINANCIAL_REPORT_STATUS_URL}?period=${currentPeriod()}`, { credentials: "include" });
      if (!res.ok) throw new Error("No se pudo cargar el estado de los reportes");
      const data = await res.json();
      const list: ReportStatusEntry[] = Array.isArray(data?.statuses) ? data.statuses : [];
      return list.filter((s) => s.status === "con_errores");
    },
    enabled: isAdmin,
  });

  const { data: pendingConnections, isError: connectionsError, refetch: refetchConnections } = useQuery({
    queryKey: ["admin-all-connections-pending"],
    queryFn: async () => {
      const res = await fetch(`${LIST_ALL_CONNECTIONS_URL}?status=pending`, { credentials: "include" });
      if (!res.ok) throw new Error("No se pudieron cargar las conexiones");
      const data = await res.json();
      return Array.isArray(data?.connections) ? (data.connections as AdminConnection[]) : [];
    },
    enabled: isAdmin,
  });
  // Un dato que no cargó no es un cero: sin respuesta, la cifra es "Sin dato".
  const connections = pendingConnections ?? [];
  const pendingText = pendingConnections ? String(pendingConnections.length) : "Sin dato";
  const attentionError = erroredError || connectionsError;
  const stalePending = connections.filter((c) => daysAgo(c.created_at) >= 7);

  const exportCsv = () => {
    if (!kpis) return;
    const lines = [
      "métrica,valor",
      `Startups activas,${kpis.counts.active_companies}`,
      `Fondos activos,${kpis.counts.active_funds}`,
      `Usuarios activos,${kpis.counts.active_users}`,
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
          <EmptyState
            icon={Compass}
            title="No pudimos cargar los indicadores."
            description="Puede ser un problema de conexión o del servidor."
            action={{ label: "Reintentar carga", onClick: () => void refetchKpis() }}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatTile label="Startups activas" value={String(kpis.counts.active_companies)} context={deltaText(kpis.deltas.active_companies)} />
            <StatTile label="Fondos activos" value={String(kpis.counts.active_funds)} context={deltaText(kpis.deltas.active_funds)} />
            <StatTile label="Usuarios activos" value={String(kpis.counts.active_users)} context={deltaText(kpis.deltas.active_users)} />
            <InteractiveCard asChild>
              <Link to="/admin/connections">
                <span className="flex items-center justify-between gap-3">
                  <span className="flex flex-col gap-1 min-w-0">
                    <span className="text-md font-medium text-text-secondary">Conexiones pendientes</span>
                    {stalePending.length > 0 && <span className="text-base text-text-secondary">{stalePending.length} hace &gt;7 días</span>}
                  </span>
                  <span className={pendingConnections ? "font-display text-display-md leading-tight tabular-nums text-text" : "text-md text-text-secondary"}>{pendingText}</span>
                </span>
              </Link>
            </InteractiveCard>
          </div>
        )}

        <div className="grid lg:grid-cols-2 gap-4">
          <Card
            title={
              <span className="flex items-center gap-2">
                <AlertTriangle size={16} strokeWidth={1.5} aria-hidden="true" /> Necesita atención
              </span>
            }
          >
            {attentionError && (
              <CardMessage
                tone="error"
                onRetry={() => {
                  if (erroredError) void refetchErrored();
                  if (connectionsError) void refetchConnections();
                }}
                retryLabel="Reintentar carga"
              >
                No pudimos revisar todo lo pendiente.
              </CardMessage>
            )}
            {erroredCompanies.length === 0 && stalePending.length === 0 ? (
              !attentionError && (
                <CardMessage tone="empty">
                  Nada necesita atención ahora. Aquí verás importaciones financieras con errores y conexiones pendientes hace 7 días o más, para destrabarlas.
                </CardMessage>
              )
            ) : (
              <CardRows>
                {erroredCompanies.slice(0, 5).map((s) => (
                  <CardRow key={s.company_id}>
                    <Link to={`/admin/startup/${s.company_id}`} className="hit-target w-full flex items-center justify-between gap-3 text-base hover:underline">
                      <span className="truncate">{s.company_name}: revisa el import financiero</span>
                      <Badge variant="danger" className="shrink-0">Con errores</Badge>
                    </Link>
                  </CardRow>
                ))}
                {stalePending.slice(0, 5).map((c) => (
                  <CardRow key={c.connection_id}>
                    <Link to="/admin/connections" className="hit-target w-full flex items-center justify-between gap-3 text-base hover:underline">
                      <span className="truncate">{c.company_name} pidió conectar con {c.fund_name}</span>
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
                <FileBarChart size={16} strokeWidth={1.5} aria-hidden="true" /> Actividad reciente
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
                      <span className="truncate">{e.summary}</span>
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
