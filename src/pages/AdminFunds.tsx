import { useUrlState } from "@/hooks/useUrlState";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { SkeletonSection } from "@/components/SkeletonSection";
import { EmptyState } from "@/components/EmptyState";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { MembersCell } from "@/components/admin/MembersCell";
import { OwnerMissingNote } from "@/components/admin/OwnerMissingNote";
import { TablePagination } from "@/components/admin/TablePagination";
import { useTablePage } from "@/hooks/useTablePage";
import { useAuth } from "@/contexts/AuthContext";
import { Badge, Button, IconButton, Switch, TextField } from "@/components/ds";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormDialog } from "@/components/FormDialog";
import { withPilotLimitLink } from "@/components/admin/PilotLimitMessage";
import { StatusBadge } from "@/components/StatusBadge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Link2, Mail, Unlink, Landmark, Building2 } from "lucide-react";
import { GATEWAY_NETWORK_MESSAGE, UNCONFIRMED_CHANGE_MESSAGE, gatewayFailureMessage, handleGatewayError } from "@/lib/adminGateway";

// Marca interna: el error ya se mostró (409 de tope de pilotos con enlace); onError no lo pisa.
const PILOT_LIMIT_HANDLED = "pilot_limit_handled";
import { OrgConsequencesList } from "@/components/admin/OrgConsequencesList";
import { OTHER_CHANGES_NOT_SAVED, orgAlreadyInactiveText, orgDeactivatedNotice, orgRemovedNotice } from "@/lib/orgDeactivation";
import {
  REQUEST_CONNECTION_URL,
  DECIDE_CONNECTION_URL,
  connectionFailureMessage,
  isCapReached,
  readConnectionFailure,
  type ConnectionFailure,
} from "@/lib/connections";
import { ConnectAnywayDialog } from "@/components/admin/ConnectAnywayDialog";
import { capText, reservedText } from "@/components/admin/FundPlanPanel";
import { LoadError } from "@/components/LoadError";
import { assertOk, errorStatus } from "@/lib/loadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { PLAN_LABELS, REASON_MAX, fetchAllFundPlans, formatPlanDate, isValidReason, todayIso, type PlanTier } from "@/lib/plans";
import { REASON_HELP, parseCap } from "@/lib/planForms";
import { FormField } from "@/components/FormField";
import { Textarea } from "@/components/ui/textarea";
import { redirectToLogin } from "@/lib/navigation";
import { API_BASE_URL } from "@/lib/apiConfig";
import { useResendAccess } from "@/hooks/useResendAccess";
import { LoadingState } from "@/components/LoadingState";

const LIST_FUNDS_URL = `${API_BASE_URL}/list-funds`;
const MANAGE_FUNDS_URL = `${API_BASE_URL}/manage-funds`;
const LIST_COMPANIES_URL = `${API_BASE_URL}/list-companies`;
const LIST_USERS_URL = `${API_BASE_URL}/list-users`;

type PortfolioEntry = { connection_id: string; company_id: string; company_name: string };
type Fund = {
  fund_id: string;
  name: string;
  is_active: boolean;
  portfolio: PortfolioEntry[];
  // Puede venir null en entidades viejas creadas antes de que este campo existiera.
  created_at: string | null;
  // Confirmado y desplegado 2026-09-21 (Bloque 5) — reemplaza a la
  // impersonación descartada, ver AdminCompanies.tsx.
  is_demo: boolean;
};
type Company = { company_id: string; name: string; is_active?: boolean };
type FundUser = {
  user_id: string;
  email: string;
  full_name: string | null;
  role: string;
  fund_id: string | null;
  is_owner?: boolean;
  is_active: boolean;
};
type StatusFilter = "all" | "active" | "inactive";

/** Tope de insignias de startups por fila; el resto se resume con "+N más". */
const PORTFOLIO_BADGE_LIMIT = 5;

export default function AdminFunds() {
  const { isAdmin, loading } = useAuth();
  const queryClient = useQueryClient();

  const { data: funds = [], isLoading: fundsLoading, error: fundsError, refetch: refetchFunds } = useQuery({
    queryKey: ["admin-funds"],
    queryFn: async () => {
      const res = await fetch(LIST_FUNDS_URL, { credentials: "include" });
      if (await handleGatewayError(res)) throw new Error("No se pudo cargar fondos");
      const data = await res.json();
      return (data.funds ?? []) as Fund[];
    },
    enabled: isAdmin,
  });

  const { data: companies = [], isError: companiesError, isLoading: companiesLoading, refetch: refetchCompanies } = useQuery({
    queryKey: ["admin-companies"],
    queryFn: async () => {
      const res = await fetch(LIST_COMPANIES_URL, { credentials: "include" });
      if (await handleGatewayError(res)) throw new Error("No se pudo cargar startups");
      const data = await res.json();
      return (data.companies ?? []) as Company[];
    },
    enabled: isAdmin,
  });

  const { data: users = [], error: usersError, refetch: refetchUsers } = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const res = await fetch(LIST_USERS_URL, { credentials: "include" });
      assertOk(res);
      const data = await res.json();
      return (data.users ?? []) as FundUser[];
    },
    enabled: isAdmin,
  });

  useUnauthorizedRedirect(errorStatus(usersError) ?? errorStatus(fundsError));

  const fundPlansQuery = useQuery({ queryKey: ["admin-fund-plans-all"], queryFn: fetchAllFundPlans, enabled: isAdmin, staleTime: 60_000, refetchOnWindowFocus: false });
  const planByFund = useMemo(() => new Map((fundPlansQuery.data?.items ?? []).map((p) => [p.fund_id, p])), [fundPlansQuery.data]);

  const invalidateFunds = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-funds"] });
    queryClient.invalidateQueries({ queryKey: ["admin-fund-plans-all"] });
    queryClient.invalidateQueries({ queryKey: ["admin-fund-plan"] });
  };

  const [statusFilter, setStatusFilter] = useUrlState<StatusFilter>("status", "all", { allowed: ["all", "active", "inactive"], replace: true, notice: (v) => `No reconocemos el estado "${v}". Mostramos todos.` });
  const visibleFunds =
    statusFilter === "all" ? funds : funds.filter((f) => f.is_active === (statusFilter === "active"));
  const {
    query: search,
    setQuery: setSearch,
    page,
    setPage,
    totalPages,
    filteredCount,
    pageItems: pagedFunds,
  } = useTablePage(visibleFunds, (f, q) => f.name.toLowerCase().includes(q));

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  // Plan inicial opcional del alta (D95): tope de startups, plan, vigencia y motivo. Vacío no es 0.
  const [newCap, setNewCap] = useState("");
  const [newPlan, setNewPlan] = useState<PlanTier>("basic");
  const [newUntil, setNewUntil] = useState("");
  const [newReason, setNewReason] = useState("");
  const [createSubmitted, setCreateSubmitted] = useState(false);
  const [createError, setCreateError] = useState<ReactNode>(null);
  const [editError, setEditError] = useState<ReactNode>(null);
  const [editing, setEditing] = useState<Fund | null>(null);
  const [editName, setEditName] = useState("");
  const [editSubmitted, setEditSubmitted] = useState(false);
  const [editActive, setEditActive] = useState(true);
  const [editDemo, setEditDemo] = useState(false);
  const [connectCompanyId, setConnectCompanyId] = useState("");
  const [disconnectTarget, setDisconnectTarget] = useState<PortfolioEntry | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Confirmación previa al desactivar (como en Startups). editError (ReactNode) se declara arriba.
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  // Reenviar acceso (Fase 6, backend confirmado 2026-09-21) — a TODOS los
  // miembros activos del fondo.
  const { resendAccess, sending: resendingAccess } = useResendAccess();
  const [resendTarget, setResendTarget] = useState<Fund | null>(null);
  const confirmResendAccess = async () => {
    if (!resendTarget) return;
    const ok = await resendAccess({ fund_id: resendTarget.fund_id });
    if (ok) setResendTarget(null);
  };

  const newReasonRef = useRef<HTMLTextAreaElement>(null);
  const sendsPlan = newCap.trim() !== "" || newUntil !== "" || newPlan !== "basic";
  const capValue = parseCap(newCap);
  const capInvalid = capValue !== null && (Number.isNaN(capValue) || capValue < 0 || capValue > 10000);
  const reasonInvalid = sendsPlan && !isValidReason(newReason);

  const createMutation = useMutation({
    mutationFn: async () => {
      const body: Record<string, unknown> = { action: "create_fund", name: newName.trim() };
      if (sendsPlan) {
        if (capValue !== null) body.connection_cap = capValue;
        body.plan = newPlan;
        if (newUntil) body.plan_valid_until = newUntil;
        body.reason = newReason.trim();
      }
      setCreateError(null);
      let res: Response;
      try {
        res = await fetch(MANAGE_FUNDS_URL, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      } catch {
        throw new Error(GATEWAY_NETWORK_MESSAGE("crear el fondo", { mayBePartial: true }));
      }
      if (res.ok) return;
      if (res.status === 401) {
        redirectToLogin();
        throw new Error("unauthorized");
      }
      if (res.status >= 500) {
        // Falla del servidor: el alta pudo quedar aplicada, no se pide "revisar los datos".
        const failure = await gatewayFailureMessage(res, "crear el fondo", { mayBePartial: true });
        throw new Error(failure ?? UNCONFIRMED_CHANGE_MESSAGE);
      }
      const data = await res.json().catch(() => null);
      const message =
        res.status === 403
          ? "Solo un admin puede crear fondos."
          : typeof data?.error === "string" && /\s/.test(data.error)
            ? data.error
            : "No pudimos crear el fondo. Revisa los datos y prueba de nuevo.";
      setCreateError(withPilotLimitLink(message, data?.code));
      throw new Error(PILOT_LIMIT_HANDLED);
    },
    onSuccess: () => {
      toast.success("Fondo creado");
      setNewName("");
      setNewCap("");
      setNewPlan("basic");
      setNewUntil("");
      setNewReason("");
      setCreateSubmitted(false);
      setCreateOpen(false);
      invalidateFunds();
    },
    onError: (e: Error) => {
      // Un rechazo del servidor ya dejó su mensaje en el diálogo (PILOT_LIMIT_HANDLED); el resto es red o 5xx.
      if (e.message !== PILOT_LIMIT_HANDLED && e.message !== "unauthorized") setCreateError(e.message);
      // El alta pudo quedar aplicada: la lista debe mostrar el estado real.
      invalidateFunds();
    },
  });

  const openEdit = (f: Fund) => {
    setEditError(null);
    setEditing(f);
    setEditName(f.name);
    setEditSubmitted(false);
    setEditActive(f.is_active);
    setEditDemo(f.is_demo);
    setConnectCompanyId("");
  };

  // deactivateOnly: el diálogo de confirmación avisa que los demás cambios del formulario no se guardan, así que solo se envía el id y is_active:false.
  const updateMutation = useMutation({
    mutationFn: async (opts?: { deactivateOnly?: boolean }) => {
      if (!editing) return;
      setEditError(null);
      const deactivateOnly = !!opts?.deactivateOnly;
      const action = deactivateOnly ? "desactivar el fondo" : "guardar los cambios del fondo";
      const changesActive = deactivateOnly || editing.is_active !== editActive;
      let res: Response;
      try {
        res = await fetch(MANAGE_FUNDS_URL, {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            deactivateOnly
              ? { fund_id: editing.fund_id, is_active: false }
              : { fund_id: editing.fund_id, name: editName.trim(), is_active: editActive, is_demo: editDemo },
          ),
        });
      } catch {
        throw new Error(GATEWAY_NETWORK_MESSAGE(action, { mayBePartial: changesActive }));
      }
      if (res.status === 409) {
        // Reactivar un fondo vuelve a sumar su tope: el rechazo queda en el diálogo, con el texto del servidor.
        const data = await res.clone().json().catch(() => null);
        if (data?.code === "pilot_cap_exceeded" && typeof data.error === "string") {
          setEditError(withPilotLimitLink(data.error, data.code));
          throw new Error(PILOT_LIMIT_HANDLED);
        }
      }
      const failure = await gatewayFailureMessage(res, action, { mayBePartial: changesActive });
      if (failure) throw new Error(failure);
    },
    onError: (e: Error) => {
      // El 409 de tope de pilotos ya dejó su mensaje con enlace en editError.
      if (e.message !== PILOT_LIMIT_HANDLED) setEditError(e.message);
      // Si el cambio pudo quedar a medias, la lista debe mostrar el estado real.
      invalidateFunds();
    },
    onSuccess: (_data, opts) => {
      toast.success(opts?.deactivateOnly ? orgDeactivatedNotice("fund") : "Fondo actualizado");
      setEditing(null);
      invalidateFunds();
    },
  });

  // El portfolio ya no se edita como checklist: cada empresa se conecta vía
  // POST /request-connection (admin salta el paso de aprobación y queda
  // "connected" directo) y se desconecta vía POST /decide-connection con el
  // connection_id que list-funds devuelve en cada item de portfolio.
  const [connecting, setConnecting] = useState(false);
  const [overrideTarget, setOverrideTarget] = useState<{ companyId: string; companyName: string; failure: ConnectionFailure } | null>(null);
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const connect = async (reason?: string) => {
    if (!editing || !connectCompanyId) return;
    const companyName = companies.find((c) => c.company_id === connectCompanyId)?.name ?? "La startup";
    setConnecting(true);
    try {
      const res = await fetch(REQUEST_CONNECTION_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: connectCompanyId, fund_id: editing.fund_id, ...(reason ? { override_cap: true, reason } : {}) }),
      });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        const failure = await readConnectionFailure(res);
        if (isCapReached(failure) && !reason) {
          // Sin cupo: el admin ve la causa exacta y puede conectar igual, con motivo, y queda auditado.
          setOverrideError(null);
          setOverrideTarget({ companyId: connectCompanyId, companyName, failure });
          return;
        }
        const message = connectionFailureMessage(failure, "admin");
        if (reason) setOverrideError(message);
        else toast.error(message);
        return;
      }
      toast.success(reason ? "Startup conectada por encima del tope" : "Startup conectada al portfolio");
      setConnectCompanyId("");
      setOverrideTarget(null);
      invalidateFunds();
    } catch {
      const message = "No pudimos conectar con el servidor. Revisa tu conexión y prueba de nuevo.";
      if (reason) setOverrideError(message);
      else toast.error(message);
    } finally {
      setConnecting(false);
    }
  };

  const disconnectMutation = useMutation({
    mutationFn: async () => {
      if (!disconnectTarget) return;
      const res = await fetch(DECIDE_CONNECTION_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connection_id: disconnectTarget.connection_id, decision: "disconnect" }),
      });
      if (await handleGatewayError(res)) throw new Error("disconnect failed");
    },
    onSuccess: () => {
      toast.success("Startup desconectada del portfolio");
      setDisconnectTarget(null);
      invalidateFunds();
    },
  });

  const removeMutation = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const action = "eliminar el fondo";
      let res: Response;
      try {
        res = await fetch(MANAGE_FUNDS_URL, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete_fund", fund_id: editing.fund_id }),
        });
      } catch {
        throw new Error(GATEWAY_NETWORK_MESSAGE(action, { mayBePartial: true }));
      }
      const failure = await gatewayFailureMessage(res, action, { mayBePartial: true });
      if (failure) throw new Error(failure);
    },
    // Igual que Desactivar: el error queda visible dentro del formulario y la lista se vuelve a leer.
    onError: (e: Error) => {
      setEditError(e.message);
      setConfirmDelete(false);
      invalidateFunds();
    },
    onSuccess: () => {
      toast.success(orgRemovedNotice("fund", !!editing?.is_active));
      setConfirmDelete(false);
      setEditing(null);
      invalidateFunds();
    },
  });

  const busy = createMutation.isPending || updateMutation.isPending || removeMutation.isPending;
  const currentFund = funds.find((f) => f.fund_id === editing?.fund_id) ?? editing;
  const connectableCompanies = companies.filter(
    (c) => !currentFund?.portfolio.some((p) => p.company_id === c.company_id)
  );
  // Lista cargada y sin nada que conectar (no es lo mismo que "todavía cargando" ni que "falló la carga").
  const noConnectableCompanies = !companiesLoading && !companiesError && connectableCompanies.length === 0;

  const create = () => {
    setCreateError(null);
    setCreateSubmitted(true);
    if (!newName.trim()) return;
    if (capInvalid) return;
    if (reasonInvalid) {
      newReasonRef.current?.focus();
      return;
    }
    createMutation.mutate();
  };
  const editNameInvalid = !editName.trim();
  const update = () => {
    setEditSubmitted(true);
    if (editNameInvalid) return;
    setEditError(null);
    if (editing?.is_active && !editActive) {
      setConfirmDeactivate(true);
      return;
    }
    updateMutation.mutate({});
  };
  const remove = () => removeMutation.mutate();
  // Si además de apagar "Activo" se cambió el nombre o la marca demo, esos cambios no se envían al desactivar desde el formulario.
  const hasOtherEdits = !!editing && (editName.trim() !== editing.name || editDemo !== editing.is_demo);

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  return (
    <AppLayout>
      <div className="page-container">
        <PageHeader
          title="Fondos"
          subtitle="Gestión de fondos y su portfolio de startups."
          action={
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus aria-hidden="true" /> Nuevo fondo
            </Button>
          }
        />

        <DataTableToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Buscar fondo por nombre…"
          filters={
            <Select value={statusFilter} onValueChange={(v: StatusFilter) => setStatusFilter(v)}>
              <SelectTrigger className="w-field-md" aria-label="Filtrar por estado"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="active">Activos</SelectItem>
                <SelectItem value="inactive">Inactivos</SelectItem>
              </SelectContent>
            </Select>
          }
        />

        {fundPlansQuery.isError && (
          <LoadError what="el plan, las conexiones y la cobertura Premium de cada fondo" status={errorStatus(fundPlansQuery.error)} onRetry={() => void fundPlansQuery.refetch()} forbiddenHint="Solo un admin puede verlo." className="mb-6" />
        )}
        {fundPlansQuery.data?.truncated && (
          <p role="status" className="mb-4 text-xs text-text-secondary">Mostramos el plan de los primeros 1.000 fondos. Para ver el resto, abre su ficha.</p>
        )}

        {fundsLoading ? (
          <SkeletonSection rows={5} columns={5} />
        ) : fundsError ? (
          <LoadError what="los fondos" status={errorStatus(fundsError)} onRetry={() => void refetchFunds()} forbiddenHint="Solo un admin puede verlos." />
        ) : (
          <>
            {usersError && (
              <div role="alert" className="mb-4 flex flex-wrap items-center gap-2 text-base text-text-secondary">
                No pudimos cargar los miembros: la columna Miembros puede estar incompleta.
                <Button size="sm" variant="secondary" onClick={() => void refetchUsers()}>Reintentar</Button>
              </div>
            )}
            <DataTable
              columns={[
                {
                  header: "Nombre",
                  cell: (f) => (
                    <Link to={`/admin/funds/${f.fund_id}`} className="font-medium inline-flex items-center gap-2 hover:underline">
                      {f.name}
                      {f.is_demo && (
                        <Badge>Demo</Badge>
                      )}
                    </Link>
                  ),
                },
                { header: "Estado", cell: (f) => <StatusBadge isActive={f.is_active} /> },
                {
                  header: "Plan y conexiones",
                  cell: (f) => {
                    if (fundPlansQuery.isLoading) return <LoadingState variant="inline" className="text-xs" />;
                    if (fundPlansQuery.isError) return <span className="text-xs text-text-secondary">Sin datos del plan</span>;
                    const plan = planByFund.get(f.fund_id)?.fund_plan ?? null;
                    if (!plan) return <span className="text-xs text-text-secondary">Sin plan ni tope cargado</span>;
                    return (
                      <div className="text-xs">
                        <span className="block text-text font-medium">
                          {plan.plan ? PLAN_LABELS[plan.plan] : "Sin dato"} · {capText(plan)}
                        </span>
                        <span className="block text-text-secondary">
                          {reservedText(plan)}
                          {formatPlanDate(plan.plan_valid_until) ? ` · hasta el ${formatPlanDate(plan.plan_valid_until)}` : ""}
                        </span>
                      </div>
                    );
                  },
                },
                {
                  header: "Miembros",
                  // El aviso va debajo de los miembros: la fila ya es alta por el plan y al lado ensancharía la tabla más que el contenedor.
                  cell: (f) => (
                    <div className="flex flex-col items-start gap-1">
                      <MembersCell members={users.filter((u) => u.fund_id === f.fund_id)} />
                      <OwnerMissingNote org={{ id: f.fund_id, kind: "fund", is_active: f.is_active }} users={users} />
                    </div>
                  ),
                },
                {
                  header: "Portfolio",
                  cell: (f) =>
                    f.portfolio.length === 0 ? (
                      <span className="text-xs text-text-secondary">Sin startups asignadas</span>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {f.portfolio.slice(0, PORTFOLIO_BADGE_LIMIT).map((p) => (
                          <Badge key={p.company_id}>{p.company_name}</Badge>
                        ))}
                        {f.portfolio.length > PORTFOLIO_BADGE_LIMIT && (
                          <span className="text-xs text-text-secondary">+{f.portfolio.length - PORTFOLIO_BADGE_LIMIT} más</span>
                        )}
                      </div>
                    ),
                },
                {
                  header: "Creado",
                  cell: (f) => (
                    <span className="text-xs text-text-secondary">
                      {f.created_at ? new Date(f.created_at).toLocaleDateString("es-AR") : "Sin dato"}
                    </span>
                  ),
                },
                {
                  header: "Acciones",
                  align: "right",
                  cellClassName: "whitespace-nowrap",
                  cell: (f) => (
                    <div className="flex items-center justify-end gap-2">
                      <IconButton
                        size="sm"
                        variant="ghost"
                        onClick={() => setResendTarget(f)}
                        label={`Reenviar acceso a ${f.name}`}
                        title="Reenviar acceso"
                        icon={<Mail aria-hidden="true" />}
                      />
                      <Button asChild size="sm" variant="ghost">
                        <Link to={`/admin/funds/${f.fund_id}?block=plan`} aria-label={`Plan y cobertura Premium de ${f.name}`}>
                          Plan y cobertura Premium
                        </Link>
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => openEdit(f)} aria-label={`Editar ${f.name}`}>
                        <Pencil aria-hidden="true" /> Editar
                      </Button>
                    </div>
                  ),
                },
              ]}
              rows={pagedFunds}
              rowKey={(f) => f.fund_id}
              emptyLabel={
                funds.length > 0 ? (
                  <EmptyState
                    bordered={false}
                    icon={Landmark}
                    title="Ningún fondo coincide."
                    description="Prueba con otro nombre o quita los filtros para ver todos."
                    action={{
                      label: "Quitar filtros",
                      onClick: () => {
                        setSearch("");
                        setStatusFilter("all");
                      },
                    }}
                  />
                ) : (
                  <EmptyState
                    bordered={false}
                    icon={Landmark}
                    title="No hay fondos todavía."
                    description="Aquí verás cada fondo con su plan, sus miembros y su portfolio. Crea el primero para conectar startups."
                    action={{ label: "Crear fondo", onClick: () => setCreateOpen(true) }}
                  />
                )
              }
            />
            <TablePagination page={page} totalPages={totalPages} totalCount={filteredCount} onPageChange={setPage} />
          </>
        )}
      </div>

      <FormDialog
        size="regular"
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Nuevo fondo"
        description="Se crea activo y sin usuarios ni portfolio todavía. Puedes cargar ahora el tope de startups y el plan, o hacerlo después desde Plan y cobertura Premium."
        onSubmit={create}
        submitLabel={createMutation.isPending ? "Creando…" : "Crear"}
        busy={busy}
        error={createError}
      >
        <FormField label="Nombre" htmlFor="new-fund-name" error={createSubmitted && !newName.trim() ? "Escribe el nombre del fondo." : undefined}>
          <Input id="new-fund-name" aria-invalid={createSubmitted && !newName.trim() ? true : undefined} aria-describedby={createSubmitted && !newName.trim() ? "new-fund-name-error" : undefined} value={newName} onChange={(e) => setNewName(e.target.value)} />
        </FormField>
        <FormField
          label="Tope de startups conectadas (opcional)"
          htmlFor="new-fund-cap"
          helpText="Si lo dejas vacío, el fondo no puede conectar startups hasta que cargues el tope."
          error={createSubmitted && capInvalid ? "El tope es un número entero entre 0 y 10000." : undefined}
        >
          <Input id="new-fund-cap" type="number" inputMode="numeric" min={0} max={10000} step={1} value={newCap} onChange={(e) => setNewCap(e.target.value)} />
        </FormField>
        <FormField label="Plan del fondo" htmlFor="new-fund-plan">
          <Select value={newPlan} onValueChange={(v: PlanTier) => setNewPlan(v)}>
            <SelectTrigger id="new-fund-plan"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="basic">Basic</SelectItem>
              <SelectItem value="premium">Premium</SelectItem>
            </SelectContent>
          </Select>
        </FormField>
        <FormField label="Vigente hasta (opcional)" htmlFor="new-fund-until" helpText="Vacío significa sin vencimiento.">
          <Input id="new-fund-until" type="date" min={todayIso()} value={newUntil} onChange={(e) => setNewUntil(e.target.value)} />
        </FormField>
        {sendsPlan && (
          <FormField
            label="Motivo"
            htmlFor="new-fund-reason"
            helpText={`${REASON_HELP} ${newReason.trim().length} de ${REASON_MAX}.`}
            error={createSubmitted && reasonInvalid ? "El motivo es obligatorio al cargar tope o plan." : undefined}
          >
            <Textarea id="new-fund-reason" ref={newReasonRef} aria-invalid={createSubmitted && reasonInvalid ? true : undefined} aria-describedby={createSubmitted && reasonInvalid ? "new-fund-reason-error" : undefined} rows={3} value={newReason} onChange={(e) => setNewReason(e.target.value)} />
          </FormField>
        )}
      </FormDialog>

      <FormDialog
        size="regular"
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title="Editar fondo"
        error={editError}
        description="Cambia su nombre y estado, gestiona el portfolio conectado o márcalo como cuenta demo."
        footerClassName="sm:justify-between"
        footer={
          <>
            <Button variant="danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
              Eliminar
            </Button>
            <div className="flex flex-col-reverse gap-3 sm:flex-row">
              <Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
              <Button variant="primary" onClick={update} disabled={busy}>Guardar</Button>
            </div>
          </>
        }
      >
        <TextField label="Nombre" value={editName} error={editSubmitted && editNameInvalid ? "Escribe el nombre del fondo." : undefined} onChange={(e) => setEditName(e.target.value)} />
        <Switch
          label={editing?.is_active ? "Activo" : "Reactivar"}
          checked={editActive}
          onCheckedChange={setEditActive}
          aria-label={editing?.is_active ? "Fondo activo" : "Reactivar fondo"}
        />
        <Switch label="Cuenta demo" hint="Para pruebas y demos. Cuenta en los KPIs y la actividad. No sale en la exportación de contactos." checked={editDemo} onCheckedChange={setEditDemo} aria-label="Cuenta demo" />
        <div>
          <p className="text-base font-medium text-text">Startups en el portfolio</p>
          <div className="mt-2 border border-border rounded-btn divide-y divide-border">
            {!currentFund || currentFund.portfolio.length === 0 ? (
              <EmptyState bordered={false} icon={Building2} title="Todavía no hay startups conectadas." description={noConnectableCompanies ? "Aquí verás las que este fondo puede consultar." : "Aquí verás las que este fondo puede consultar. Elige una abajo y conéctala."} className="p-4" />
            ) : (
              currentFund.portfolio.map((p) => (
                <div key={p.company_id} className="flex items-center justify-between gap-2 px-3 py-2 text-base">
                  <span className="truncate">{p.company_name}</span>
                  <Button
                    size="sm"
                    variant="danger"
                    className="shrink-0"
                    icon={<Unlink aria-hidden="true" />}
                    onClick={() => setDisconnectTarget(p)}
                  >
                    Desconectar
                  </Button>
                </div>
              ))
            )}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Select value={connectCompanyId} onValueChange={setConnectCompanyId} disabled={companiesLoading || companiesError || noConnectableCompanies}>
              <SelectTrigger className="flex-1" aria-label="Startup para conectar">
                <SelectValue placeholder="Elegir startup para conectar…" />
              </SelectTrigger>
              <SelectContent>
                {connectableCompanies.map((c) => (
                  <SelectItem key={c.company_id} value={c.company_id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              variant="secondary"
              disabled={!connectCompanyId || connecting}
              onClick={() => connect()}
            >
              <Link2 aria-hidden="true" /> Conectar
            </Button>
          </div>
          {companiesError && (
            // Fuera del listbox: un botón dentro de un Select no se alcanza con teclado (Radix bloquea Tab) y no es una opción válida.
            <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-xs text-text-secondary">
              No pudimos cargar las startups.
              <Button type="button" variant="secondary" size="sm" onClick={() => void refetchCompanies()}>Reintentar</Button>
            </div>
          )}
          {noConnectableCompanies && (
            // Fuera del listbox (a 390 px un mensaje largo dentro del Select se salía de la pantalla) y con el selector deshabilitado.
            <p className="mt-2 text-xs text-text-secondary">No hay más startups para conectar. Las nuevas aparecerán aquí cuando se creen.</p>
          )}
          <p className="text-xs text-text-secondary mt-1">
            La conexión queda activa de inmediato, sin pasar por aprobación.
          </p>
        </div>
      </FormDialog>

      {overrideTarget && editing && (
        <ConnectAnywayDialog
          companyName={overrideTarget.companyName}
          fundName={editing.name}
          cause={connectionFailureMessage(overrideTarget.failure, "admin")}
          busy={connecting}
          error={overrideError}
          onClose={() => setOverrideTarget(null)}
          onConfirm={(reason) => connect(reason)}
        />
      )}

      <ConfirmationDialog
        open={!!disconnectTarget}
        onOpenChange={(open) => !open && setDisconnectTarget(null)}
        title="Desconectar startup"
        description={
          <>
            ¿Desconectar a{" "}
            <span className="text-text font-medium">{disconnectTarget?.company_name}</span> del portfolio de{" "}
            {editing?.name}? Se desactiva todo lo que la startup compartió con el fondo. Si quieren reconectar, alguna de las dos partes deberá enviar una nueva solicitud.
          </>
        }
        confirmLabel="Desconectar"
        variant="destructive"
        busy={disconnectMutation.isPending}
        onConfirm={() => disconnectMutation.mutate()}
      />

      <ConfirmationDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`¿Eliminar ${editing?.name}?`}
        description="Revisa qué cambia antes de confirmar."
        confirmLabel="Eliminar"
        variant="destructive"
        onConfirm={remove}
        busy={busy}
      >
        {editing && !editing.is_active ? <p>{orgAlreadyInactiveText("fund")}</p> : <OrgConsequencesList kind="fund" />}
      </ConfirmationDialog>

      <ConfirmationDialog
        open={confirmDeactivate}
        onOpenChange={setConfirmDeactivate}
        title={`¿Desactivar ${editing?.name ?? "este fondo"}?`}
        description="Revisa qué cambia antes de confirmar."
        confirmLabel="Desactivar"
        busyLabel="Desactivando…"
        variant="destructive"
        onConfirm={() => updateMutation.mutate({ deactivateOnly: true }, { onSettled: () => setConfirmDeactivate(false) })}
        busy={updateMutation.isPending}
      >
        <OrgConsequencesList kind="fund" extra={hasOtherEdits ? OTHER_CHANGES_NOT_SAVED : undefined} />
      </ConfirmationDialog>

      <ConfirmationDialog
        open={!!resendTarget}
        onOpenChange={(o) => !o && setResendTarget(null)}
        title={`¿Reenviar acceso a todos los miembros de ${resendTarget?.name}?`}
        description="Cada miembro activo de este fondo recibe un nuevo acceso por correo. El anterior deja de servir. El nuevo es de un solo uso y vence en 7 días."
        confirmLabel="Reenviar"
        onConfirm={confirmResendAccess}
        busy={resendingAccess}
      />
    </AppLayout>
  );
}