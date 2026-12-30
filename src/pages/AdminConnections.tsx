import { track } from "@/lib/analytics";
import { useUrlPatch, useUrlState } from "@/hooks/useUrlState";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { SkeletonSection } from "@/components/SkeletonSection";
import { EmptyState } from "@/components/EmptyState";
import { Badge, Button, IconButton, type BadgeVariant } from "@/components/ds";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { useTablePage } from "@/hooks/useTablePage";
import { TablePagination } from "@/components/admin/TablePagination";
import { handleGatewayError } from "@/lib/adminGateway";
import { API_BASE_URL } from "@/lib/apiConfig";
import {
  LIST_ALL_CONNECTIONS_URL,
  DECIDE_CONNECTION_URL,
  connectionFailureMessage,
  isCapReached,
  readConnectionFailure,
  type AdminConnection,
  type ConnectionFailure,
  type ConnectionStatus,
} from "@/lib/connections";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { LoadError } from "@/components/LoadError";
import { assertOk, errorStatus } from "@/lib/loadError";
import { ConnectAnywayDialog } from "@/components/admin/ConnectAnywayDialog";
import { redirectToLogin } from "@/lib/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { MoreVertical, Network } from "lucide-react";
import { LoadingState } from "@/components/LoadingState";

const LIST_COMPANIES_URL = `${API_BASE_URL}/list-companies`;
const LIST_FUNDS_URL = `${API_BASE_URL}/list-funds`;

/** Consulta de organizaciones: con 401 se vuelve al login; cualquier otro fallo lanza HttpError para mostrar el aviso con Reintentar. */
function assertOrgListOk(res: Response): void {
  if (res.status === 401) redirectToLogin();
  assertOk(res);
}

type StatusFilter = "all" | ConnectionStatus;

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  pending: "Pendiente",
  connected: "Conectada",
  rejected: "Rechazada",
  cancelled: "Cancelada",
  disconnected: "Desconectada",
  expired: "Invitación vencida",
};
const STATUS_BADGE: Record<ConnectionStatus, BadgeVariant> = {
  pending: "warning",
  connected: "success",
  rejected: "neutral",
  cancelled: "neutral",
  disconnected: "neutral",
  expired: "neutral",
};

const ORG_LABEL = { company: "Startup", fund: "Fondo" } as const;

/** "Startup · Ana Pérez": qué lado pidió la conexión y quién. Lo que el servidor no trae se dice, no se inventa. */
function startedBy(c: AdminConnection): string {
  const org = ORG_LABEL[c.requested_by_org_type];
  return org ? `${org} · ${c.requested_by_name || "Sin dato"}` : "Sin dato";
}

function daysAgo(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

export default function AdminConnections() {
  const { isAdmin, loading } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useUrlState<StatusFilter>("status", "all", { allowed: ["all", "pending", "connected", "rejected", "cancelled", "disconnected", "expired"], replace: true, notice: (v) => `No reconocemos el estado "${v}". Mostramos todas.` });
  // La ficha de startup enlaza por id (`?company=`), y la de fondo con `?fund=`.
  const [companyFilter] = useUrlState<string>("company", "", { replace: true });
  const [fundFilter] = useUrlState<string>("fund", "", { replace: true });
  const patchUrl = useUrlPatch();
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data: connections = [], isLoading, error: connectionsError, refetch } = useQuery({
    queryKey: ["admin-all-connections"],
    queryFn: async () => {
      const res = await fetch(LIST_ALL_CONNECTIONS_URL, { credentials: "include" });
      if (await handleGatewayError(res)) throw new Error("No se pudo cargar conexiones");
      const data = await res.json();
      return (data.connections ?? []) as AdminConnection[];
    },
    enabled: isAdmin,
  });

  // Para validar el id de `?company=` o `?fund=` contra las organizaciones que existen (mismas listas que Usuarios).
  const { data: companies = [], isSuccess: companiesLoaded, error: companiesError, refetch: refetchCompanies } = useQuery({
    queryKey: ["admin-companies-ids"],
    queryFn: async () => {
      const res = await fetch(LIST_COMPANIES_URL, { credentials: "include" });
      assertOrgListOk(res);
      const data = await res.json();
      return (data.companies ?? []) as { company_id: string; name: string }[];
    },
    enabled: isAdmin && !!companyFilter,
  });
  const { data: funds = [], isSuccess: fundsLoaded, error: fundsError, refetch: refetchFunds } = useQuery({
    queryKey: ["admin-funds-ids"],
    queryFn: async () => {
      const res = await fetch(LIST_FUNDS_URL, { credentials: "include" });
      assertOrgListOk(res);
      const data = await res.json();
      return (data.funds ?? []) as { fund_id: string; name: string }[];
    },
    enabled: isAdmin && !companyFilter && !!fundFilter,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin-all-connections"] });

  // "Conectar igual": cuando el fondo no tiene cupo el servidor responde 409 y el admin puede sobrescribir con motivo.
  const [override, setOverride] = useState<{ connection: AdminConnection; failure: ConnectionFailure } | null>(null);
  const [overrideError, setOverrideError] = useState<string | null>(null);

  const decide = async (
    connection_id: string,
    decision: "approve" | "reject" | "disconnect",
    successMsg: string,
    opts?: { reason?: string; connection?: AdminConnection },
  ): Promise<boolean> => {
    setBusyId(connection_id);
    try {
      const res = await fetch(DECIDE_CONNECTION_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connection_id, decision, ...(opts?.reason ? { override_cap: true, reason: opts.reason } : {}) }),
      });
      if (res.status === 401) {
        redirectToLogin();
        return false;
      }
      if (!res.ok) {
        const failure = await readConnectionFailure(res);
        if (isCapReached(failure) && decision === "approve" && opts?.connection && !opts.reason) {
          setOverrideError(null);
          setOverride({ connection: opts.connection, failure });
          return false;
        }
        const message = connectionFailureMessage(failure, "admin");
        if (opts?.reason) setOverrideError(message);
        else toast.error(message);
        return false;
      }
      if (decision === "approve") track("connection_established");
      toast.success(successMsg);
      setOverride(null);
      invalidate();
      return true;
    } catch {
      const message = "No pudimos conectar con el servidor. Revisa tu conexión y prueba de nuevo.";
      if (opts?.reason) setOverrideError(message);
      else toast.error(message);
      return false;
    } finally {
      setBusyId(null);
    }
  };

  // Desconectar es destructivo: se confirma antes de enviar.
  const [disconnectTarget, setDisconnectTarget] = useState<AdminConnection | null>(null);

  // Un id que no existe no filtra: la lista queda completa y el aviso lo dice. Sin la lista de organizaciones cargada no se afirma nada.
  const orgListLoaded = companyFilter ? companiesLoaded : fundFilter ? fundsLoaded : false;
  const orgName = companyFilter
    ? companies.find((c) => c.company_id === companyFilter)?.name
    : fundFilter
      ? funds.find((f) => f.fund_id === fundFilter)?.name
      : undefined;
  const idFilterUnknown = orgListLoaded && orgName === undefined;
  const byId = connections.filter(
    (c) => idFilterUnknown || ((!companyFilter || c.company_id === companyFilter) && (!fundFilter || c.fund_id === fundFilter)),
  );
  const visible = statusFilter === "all" ? byId : byId.filter((c) => c.status === statusFilter);
  const idFilterName = orgName ?? (companyFilter ? connections.find((c) => c.company_id === companyFilter)?.company_name : fundFilter ? connections.find((c) => c.fund_id === fundFilter)?.fund_name : undefined);
  const clearIdFilter = () => patchUrl({ company: null, fund: null }, { replace: true });
  const {
    query: search,
    setQuery: setSearch,
    pageItems: pagedConnections,
    page,
    setPage,
    totalPages,
    filteredCount,
  } = useTablePage(visible, (c, q) => (c.company_name ?? "").toLowerCase().includes(q) || (c.fund_name ?? "").toLowerCase().includes(q));

  // Los contadores del filtro cuentan lo mismo que se puede recorrer: respetan el filtro por organización.
  const pendingCount = byId.filter((c) => c.status === "pending").length;
  // Si no se pudo validar la organización del enlace, no se afirma que "no tiene conexiones": se avisa del fallo.
  const orgError = companyFilter ? companiesError : fundFilter ? fundsError : null;

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  return (
    <AppLayout>
      <div className="page-container">
        <PageHeader
          title="Conexiones"
          subtitle="Todas las solicitudes entre startups y fondos de la plataforma, en cualquier estado."
        />

        <DataTableToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Buscar startup o fondo…"
          filters={
            <Select value={statusFilter} onValueChange={(v: StatusFilter) => { setStatusFilter(v); setPage(1); }}>
              <SelectTrigger className="w-field-lg" aria-label="Filtrar por estado"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{connectionsError ? "Todas" : `Todas (${byId.length})`}</SelectItem>
                <SelectItem value="pending">{connectionsError ? "Pendientes" : `Pendientes (${pendingCount})`}</SelectItem>
                <SelectItem value="connected">Activas</SelectItem>
                <SelectItem value="rejected">Rechazadas</SelectItem>
                <SelectItem value="cancelled">Canceladas</SelectItem>
                <SelectItem value="disconnected">Desconectadas</SelectItem>
                <SelectItem value="expired">Invitaciones vencidas</SelectItem>
              </SelectContent>
            </Select>
          }
        />

        {(companyFilter || fundFilter) && !isLoading && !connectionsError && (orgListLoaded || idFilterName) && (
          <p className="mb-4 flex flex-wrap items-center gap-2 text-base text-text-secondary" role="status">
            {idFilterUnknown
              ? `No encontramos ${companyFilter ? "esa startup" : "ese fondo"}.`
              : byId.length === 0
                ? `${companyFilter ? "Esta startup" : "Este fondo"} no tiene conexiones.`
                : `Mostrando las conexiones de ${idFilterName}.`}
            <Button size="sm" variant="ghost" onClick={clearIdFilter}>
              Quitar filtro
            </Button>
          </p>
        )}

        {isLoading ? (
          <SkeletonSection rows={6} columns={5} />
        ) : connectionsError ? (
          <LoadError what="las conexiones" status={errorStatus(connectionsError)} onRetry={() => void refetch()} forbiddenHint="Solo un admin puede verlas." />
        ) : orgError && byId.length === 0 ? (
          <LoadError
            what={companyFilter ? "la startup" : "el fondo"}
            status={errorStatus(orgError)}
            onRetry={() => void (companyFilter ? refetchCompanies() : refetchFunds())}
            forbiddenHint="Solo un admin puede verlo."
          />
        ) : (
          <DataTable
            columns={[
              {
                header: "Startup",
                cell: (c) => (
                  <Link to={`/admin/startup/${c.company_id}`} className="font-medium hover:underline">
                    {c.company_name}
                  </Link>
                ),
              },
              {
                header: "Fondo",
                cell: (c) => (
                  <Link to={`/admin/funds/${c.fund_id}`} className="font-medium hover:underline">
                    {c.fund_name}
                  </Link>
                ),
              },
              {
                header: "Estado",
                cell: (c) => (
                  <span className="inline-flex items-center gap-2">
                    <Badge variant={STATUS_BADGE[c.status]}>{STATUS_LABEL[c.status]}</Badge>
                    {c.status === "pending" && daysAgo(c.created_at) >= 7 && (
                      <span className="text-xs text-text-secondary">hace {daysAgo(c.created_at)} días</span>
                    )}
                  </span>
                ),
              },
              {
                header: "Fecha",
                cell: (c) => (
                  <span className="text-xs text-text-secondary">{new Date(c.created_at).toLocaleDateString("es-AR")}</span>
                ),
              },
              {
                header: "Inició",
                cell: (c) => <span className="text-text-secondary">{startedBy(c)}</span>,
              },
              {
                header: "Acciones",
                align: "right",
                cellClassName: "whitespace-nowrap",
                cell: (c) =>
                  c.status === "pending" ? (
                    <div className="flex items-center justify-end gap-3">
                      <Button size="sm" variant="secondary" disabled={busyId === c.connection_id} onClick={() => decide(c.connection_id, "approve", "Conexión aprobada", { connection: c })}>
                        Aprobar
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busyId === c.connection_id} onClick={() => decide(c.connection_id, "reject", "Solicitud rechazada")}>
                        Rechazar
                      </Button>
                    </div>
                  ) : c.status === "connected" ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <IconButton
                          size="sm"
                          variant="ghost"
                          disabled={busyId === c.connection_id}
                          label={`Más acciones de ${c.company_name} con ${c.fund_name}`}
                          icon={<MoreVertical aria-hidden="true" />}
                        />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setDisconnectTarget(c)}>Desconectar</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : (
                    <span className="text-xs text-text-secondary">Sin acciones</span>
                  ),
              },
            ]}
            rows={pagedConnections}
            rowKey={(c) => c.connection_id}
            emptyLabel={
              byId.length > 0 || connections.length > 0 ? (
                <EmptyState
                  bordered={false}
                  icon={Network}
                  title="Ninguna conexión coincide."
                  description="Prueba con otro nombre o quita los filtros para ver todas."
                  action={{
                    label: "Quitar filtros",
                    onClick: () => {
                      setSearch("");
                      setStatusFilter("all");
                      clearIdFilter();
                    },
                  }}
                />
              ) : (
                <EmptyState
                  bordered={false}
                  icon={Network}
                  title="No hay conexiones todavía."
                  description="Aquí verás las solicitudes entre startups y fondos, para aprobarlas o desconectarlas. También puedes conectar una startup al editar un fondo."
                  action={{ label: "Abrir Fondos", onClick: () => navigate("/admin/funds") }}
                />
              )
            }
          />
        )}
        {!isLoading && !connectionsError && !(orgError && byId.length === 0) && (
          <TablePagination page={page} totalPages={totalPages} totalCount={filteredCount} onPageChange={setPage} />
        )}
      </div>

      <ConfirmationDialog
        open={!!disconnectTarget}
        onOpenChange={(o) => !o && setDisconnectTarget(null)}
        title="¿Desconectar la startup del fondo?"
        description={`${disconnectTarget?.company_name || "La startup"} deja de estar conectada con ${disconnectTarget?.fund_name || "el fondo"} y se desactiva todo lo que la startup compartió con ese fondo. Si quieren reconectar, alguna de las dos partes deberá enviar una nueva solicitud.`}
        confirmLabel="Desconectar"
        variant="destructive"
        busy={!!disconnectTarget && busyId === disconnectTarget.connection_id}
        onConfirm={async () => {
          if (!disconnectTarget) return;
          const ok = await decide(disconnectTarget.connection_id, "disconnect", "Startup desconectada del fondo");
          if (ok) setDisconnectTarget(null);
        }}
      />

      {override && (
        <ConnectAnywayDialog
          companyName={override.connection.company_name}
          fundName={override.connection.fund_name}
          cause={connectionFailureMessage(override.failure, "admin")}
          busy={busyId === override.connection.connection_id}
          error={overrideError}
          onClose={() => setOverride(null)}
          onConfirm={(reason) => decide(override.connection.connection_id, "approve", "Conexión aprobada por encima del tope.", { reason, connection: override.connection })}
        />
      )}
    </AppLayout>
  );
}
