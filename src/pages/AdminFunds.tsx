import { useUrlState } from "@/hooks/useUrlState";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { useMemo, useRef, useState } from "react";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { FormDialog } from "@/components/FormDialog";
import { StatusBadge } from "@/components/StatusBadge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Link2, Unlink, Landmark, Building2 } from "lucide-react";
import { handleGatewayError } from "@/lib/adminGateway";
import {
  REQUEST_CONNECTION_URL,
  DECIDE_CONNECTION_URL,
  connectionFailureMessage,
  isCapReached,
  readConnectionFailure,
  type ConnectionFailure,
} from "@/lib/connections";
import { ConnectAnywayDialog } from "@/components/admin/ConnectAnywayDialog";
import { FundPlanPanel, capText, reservedText } from "@/components/admin/FundPlanPanel";
import { LoadError } from "@/components/LoadError";
import { errorStatus } from "@/lib/loadError";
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
  is_active: boolean;
};
type StatusFilter = "all" | "active" | "inactive";

export default function AdminFunds() {
  const { isAdmin, loading } = useAuth();
  const queryClient = useQueryClient();

  const { data: funds = [], isLoading: fundsLoading } = useQuery({
    queryKey: ["admin-funds"],
    queryFn: async () => {
      const res = await fetch(LIST_FUNDS_URL, { credentials: "include" });
      if (await handleGatewayError(res)) throw new Error("No se pudo cargar fondos");
      const data = await res.json();
      return (data.funds ?? []) as Fund[];
    },
    enabled: isAdmin,
  });

  const { data: companies = [] } = useQuery({
    queryKey: ["admin-companies"],
    queryFn: async () => {
      const res = await fetch(LIST_COMPANIES_URL, { credentials: "include" });
      if (await handleGatewayError(res)) throw new Error("No se pudo cargar startups");
      const data = await res.json();
      return (data.companies ?? []) as Company[];
    },
    enabled: isAdmin,
  });

  const { data: users = [] } = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const res = await fetch(LIST_USERS_URL, { credentials: "include" });
      if (!res.ok) return [] as FundUser[];
      const data = await res.json();
      return (data.users ?? []) as FundUser[];
    },
    enabled: isAdmin,
  });

  const fundPlansQuery = useQuery({ queryKey: ["admin-fund-plans-all"], queryFn: fetchAllFundPlans, enabled: isAdmin, staleTime: 60_000, refetchOnWindowFocus: false });
  const planByFund = useMemo(() => new Map((fundPlansQuery.data?.items ?? []).map((p) => [p.fund_id, p])), [fundPlansQuery.data]);
  const [managingPlan, setManagingPlan] = useState<Fund | null>(null);

  const invalidateFunds = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-funds"] });
    queryClient.invalidateQueries({ queryKey: ["admin-fund-plans-all"] });
    queryClient.invalidateQueries({ queryKey: ["admin-fund-plan"] });
  };

  const [statusFilter, setStatusFilter] = useUrlState<StatusFilter>("estado", "all", { allowed: ["all", "active", "inactive"], replace: true, notice: (v) => `No reconocemos el estado "${v}". Mostramos todos.` });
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
  const [createError, setCreateError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Fund | null>(null);
  const [editName, setEditName] = useState("");
  const [editActive, setEditActive] = useState(true);
  const [editDemo, setEditDemo] = useState(false);
  const [connectCompanyId, setConnectCompanyId] = useState("");
  const [disconnectTarget, setDisconnectTarget] = useState<PortfolioEntry | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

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
      const res = await fetch(MANAGE_FUNDS_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) return;
      const data = await res.json().catch(() => null);
      if (res.status === 401) {
        redirectToLogin();
        throw new Error("unauthorized");
      }
      const message =
        res.status === 403
          ? "Solo un admin puede crear fondos."
          : typeof data?.error === "string" && /\s/.test(data.error)
            ? data.error
            : "No pudimos crear el fondo. Revisa los datos y prueba de nuevo.";
      setCreateError(message);
      throw new Error("create failed");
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
    onError: () => {
      // El mensaje ya quedó en el diálogo; no se declara éxito.
    },
  });

  const openEdit = (f: Fund) => {
    setEditing(f);
    setEditName(f.name);
    setEditActive(f.is_active);
    setEditDemo(f.is_demo);
    setConnectCompanyId("");
  };

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const res = await fetch(MANAGE_FUNDS_URL, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fund_id: editing.fund_id,
          name: editName.trim(),
          is_active: editActive,
          is_demo: editDemo,
        }),
      });
      if (await handleGatewayError(res)) throw new Error("update failed");
    },
    onSuccess: () => {
      toast.success("Fondo actualizado");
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
      const res = await fetch(MANAGE_FUNDS_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_fund", fund_id: editing.fund_id }),
      });
      if (await handleGatewayError(res)) throw new Error("delete failed");
    },
    onSuccess: () => {
      toast.success("Fondo desactivado. Se borra definitivamente en 30 días; hasta entonces lo puedes reactivar desde Editar.");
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

  const create = () => {
    setCreateError(null);
    setCreateSubmitted(true);
    if (!newName.trim()) return toast.error("Nombre requerido");
    if (capInvalid) return;
    if (reasonInvalid) {
      newReasonRef.current?.focus();
      return;
    }
    createMutation.mutate();
  };
  const update = () => updateMutation.mutate();
  const remove = () => removeMutation.mutate();

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto px-8 py-12">
        <PageHeader
          title="Fondos"
          subtitle="Gestión de fondos y su portfolio de startups."
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus size={14} className="mr-1" /> Nuevo fondo
            </Button>
          }
        />

        <DataTableToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Buscar fondo por nombre…"
          filters={
            <Select value={statusFilter} onValueChange={(v: StatusFilter) => setStatusFilter(v)}>
              <SelectTrigger className="w-40 h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="active">Activos</SelectItem>
                <SelectItem value="inactive">Inactivos</SelectItem>
              </SelectContent>
            </Select>
          }
        />

        {fundPlansQuery.isError && (
          <LoadError what="el plan y los seats de cada fondo" status={errorStatus(fundPlansQuery.error)} onRetry={() => void fundPlansQuery.refetch()} forbiddenHint="Solo un admin puede verlo." className="mb-6" />
        )}
        {fundPlansQuery.data?.truncated && (
          <p role="status" className="mb-4 text-xs text-muted-foreground">Mostramos el plan de los primeros 1.000 fondos. Para ver el resto, abre su ficha.</p>
        )}

        {fundsLoading ? (
          <SkeletonSection rows={5} columns={5} />
        ) : (
          <>
            <DataTable
              columns={[
                {
                  header: "Nombre",
                  cell: (f) => (
                    <Link to={`/admin/funds/${f.fund_id}`} className="font-medium inline-flex items-center gap-1.5 hover:underline">
                      {f.name}
                      {f.is_demo && (
                        <span className="text-[0.6875rem] font-medium uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-teal-subtle text-teal-dark">
                          Demo
                        </span>
                      )}
                    </Link>
                  ),
                },
                { header: "Estado", cell: (f) => <StatusBadge isActive={f.is_active} /> },
                {
                  header: "Plan y seats",
                  cell: (f) => {
                    if (fundPlansQuery.isLoading) return <LoadingState variant="inline" className="text-xs" />;
                    if (fundPlansQuery.isError) return <span className="text-xs text-muted-foreground">Sin datos del plan</span>;
                    const plan = planByFund.get(f.fund_id)?.fund_plan ?? null;
                    if (!plan) return <span className="text-xs text-muted-foreground">Sin plan ni tope cargado</span>;
                    return (
                      <div className="text-xs">
                        <span className="block text-foreground font-medium">
                          {plan.plan ? PLAN_LABELS[plan.plan] : "Sin dato"} · {capText(plan)}
                        </span>
                        <span className="block text-muted-foreground">
                          {reservedText(plan)}
                          {formatPlanDate(plan.plan_valid_until) ? ` · hasta el ${formatPlanDate(plan.plan_valid_until)}` : ""}
                        </span>
                      </div>
                    );
                  },
                },
                {
                  header: "Miembros",
                  cell: (f) => (
                    <>
                      <MembersCell members={users.filter((u) => u.fund_id === f.fund_id)} />
                      <OwnerMissingNote org={{ id: f.fund_id, kind: "fund", is_active: f.is_active }} users={users} />
                    </>
                  ),
                },
                {
                  header: "Portfolio",
                  cell: (f) =>
                    f.portfolio.length === 0 ? (
                      <span className="text-xs text-muted-foreground">Sin startups asignadas</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {f.portfolio.map((p) => (
                          <span
                            key={p.company_id}
                            className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-surface border border-border"
                          >
                            {p.company_name}
                          </span>
                        ))}
                      </div>
                    ),
                },
                {
                  header: "Creado",
                  cell: (f) => (
                    <span className="text-xs text-muted-foreground">
                      {f.created_at ? new Date(f.created_at).toLocaleDateString("es-AR") : "Sin dato"}
                    </span>
                  ),
                },
                {
                  header: "Acciones",
                  align: "right",
                  cellClassName: "whitespace-nowrap",
                  cell: (f) => (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setResendTarget(f)}
                        aria-label={`Reenviar acceso a ${f.name}`}
                        title="Reenviar acceso"
                      >
                        <Link2 size={12} />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setManagingPlan(f)} aria-label={`Plan y seats de ${f.name}`}>
                        Plan y seats
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => openEdit(f)}>
                        <Pencil size={12} className="mr-1" /> Editar
                      </Button>
                    </>
                  ),
                },
              ]}
              rows={pagedFunds}
              rowKey={(f) => f.fund_id}
              emptyLabel={
                <EmptyState
                  bordered={false}
                  icon={Landmark}
                  title="No hay fondos todavía."
                  description="Cuando se cree un fondo, va a aparecer aquí."
                  action={{ label: "Nuevo fondo", onClick: () => setCreateOpen(true) }}
                />
              }
            />
            <TablePagination page={page} totalPages={totalPages} totalCount={filteredCount} onPageChange={setPage} />
          </>
        )}
      </div>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Nuevo fondo"
        description="Se crea activo y sin usuarios ni portfolio todavía. Puedes cargar ahora el tope de startups y el plan, o hacerlo después desde Plan y seats."
        onSubmit={create}
        submitLabel={createMutation.isPending ? "Creando…" : "Crear"}
        busy={busy}
      >
        <FormField label="Nombre" htmlFor="new-fund-name">
          <Input id="new-fund-name" value={newName} onChange={(e) => setNewName(e.target.value)} />
        </FormField>
        <FormField
          label="Tope de startups conectadas (opcional)"
          htmlFor="new-fund-cap"
          helpText="Si lo dejas vacío, el fondo no puede conectar startups hasta que cargues el tope."
          error={createSubmitted && capInvalid ? "El tope es un número entero entre 0 y 10000." : undefined}
        >
          <Input id="new-fund-cap" type="number" inputMode="numeric" min={0} max={10000} step={1} value={newCap} onChange={(e) => setNewCap(e.target.value)} className="h-11" />
        </FormField>
        <FormField label="Plan del fondo" htmlFor="new-fund-plan">
          <Select value={newPlan} onValueChange={(v: PlanTier) => setNewPlan(v)}>
            <SelectTrigger id="new-fund-plan" className="h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="basic">Basic</SelectItem>
              <SelectItem value="premium">Premium</SelectItem>
            </SelectContent>
          </Select>
        </FormField>
        <FormField label="Vigente hasta (opcional)" htmlFor="new-fund-until" helpText="Vacío significa sin vencimiento.">
          <Input id="new-fund-until" type="date" min={todayIso()} value={newUntil} onChange={(e) => setNewUntil(e.target.value)} className="h-11" />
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
        {createError && (
          <p role="alert" className="text-sm text-destructive-dark">
            {createError}
          </p>
        )}
      </FormDialog>

      <FormDialog
        open={!!managingPlan}
        onOpenChange={(o) => !o && setManagingPlan(null)}
        title={`Plan y seats de ${managingPlan?.name}`}
        description="Tope de startups conectadas, plan y vigencia. Cada cambio pide un motivo y queda registrado."
        contentClassName="sm:max-w-2xl"
        footer={
          <Button variant="ghost" onClick={() => setManagingPlan(null)}>
            Cerrar
          </Button>
        }
      >
        {managingPlan && <FundPlanPanel fundId={managingPlan.fund_id} fundName={managingPlan.name} />}
      </FormDialog>

      <FormDialog
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title="Editar fondo"
        description="Cambia su nombre y estado, gestiona el portfolio conectado o márcalo como cuenta demo."
        contentClassName="sm:max-w-lg"
        footerClassName="sm:justify-between"
        footer={
          <>
            <Button variant="destructive" onClick={() => setConfirmDelete(true)} disabled={busy}>
              <Trash2 size={14} className="mr-1" /> Eliminar
            </Button>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
              <Button onClick={update} disabled={busy}>Guardar</Button>
            </div>
          </>
        }
      >
        <div>
          <Label className="text-xs">Nombre</Label>
          <Input value={editName} onChange={(e) => setEditName(e.target.value)} className="mt-1" />
        </div>
        <div className="flex items-center justify-between">
          <Label className="text-sm">{editing?.is_active ? "Activo" : "Reactivar"}</Label>
          <Switch checked={editActive} onCheckedChange={setEditActive} aria-label={editing?.is_active ? "Fondo activo" : "Reactivar fondo"} />
        </div>
        <div className="flex items-center justify-between">
          <div>
            <Label className="text-sm">Cuenta demo</Label>
            <p className="text-xs text-muted-foreground">Para pruebas/demos: excluida de KPIs y actividad real.</p>
          </div>
          <Switch checked={editDemo} onCheckedChange={setEditDemo} aria-label="Cuenta demo" />
        </div>
        <div>
          <Label className="text-xs">Startups en el portfolio</Label>
          <div className="mt-2 max-h-48 overflow-y-auto border border-border rounded-md divide-y divide-border">
            {!currentFund || currentFund.portfolio.length === 0 ? (
              <EmptyState bordered={false} icon={Building2} title="Sin startups conectadas." className="p-4" />
            ) : (
              currentFund.portfolio.map((p) => (
                <div key={p.company_id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="truncate">{p.company_name}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="shrink-0 h-7 px-2 text-muted-foreground hover:text-destructive-dark"
                    onClick={() => setDisconnectTarget(p)}
                  >
                    <Unlink size={12} className="mr-1" /> Desconectar
                  </Button>
                </div>
              ))
            )}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Select value={connectCompanyId} onValueChange={setConnectCompanyId}>
              <SelectTrigger className="h-9 flex-1" aria-label="Startup para conectar">
                <SelectValue placeholder="Elegir startup para conectar…" />
              </SelectTrigger>
              <SelectContent>
                {connectableCompanies.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-muted-foreground">No hay más startups para conectar.</div>
                ) : (
                  connectableCompanies.map((c) => (
                    <SelectItem key={c.company_id} value={c.company_id}>
                      {c.name}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              variant="outline"
              disabled={!connectCompanyId || connecting}
              onClick={() => connect()}
            >
              <Link2 size={12} className="mr-1" /> Conectar
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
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
            <span className="text-foreground font-medium">{disconnectTarget?.company_name}</span> del portfolio de{" "}
            {editing?.name}? Si quieren reconectar, alguna de las dos partes deberá enviar una nueva solicitud.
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
        description="Se desactiva ahora y se borra definitivamente en 30 días. Hasta entonces lo puedes reactivar desde Editar. Sus inversores pierden el vínculo con el fondo (no se restablece al reactivarlo; sus cuentas no se eliminan) y sus conexiones y solicitudes pendientes se cancelan."
        confirmLabel="Eliminar"
        variant="destructive"
        onConfirm={remove}
        busy={busy}
      />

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