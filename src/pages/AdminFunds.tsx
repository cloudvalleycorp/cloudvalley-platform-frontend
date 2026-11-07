import { useUrlState } from "@/hooks/useUrlState";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { useState } from "react";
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
import { REQUEST_CONNECTION_URL, DECIDE_CONNECTION_URL } from "@/lib/connections";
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
      if (await handleGatewayError(res)) throw new Error("No se pudo cargar empresas");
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

  const invalidateFunds = () => queryClient.invalidateQueries({ queryKey: ["admin-funds"] });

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

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(MANAGE_FUNDS_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create_fund", name: newName.trim() }),
      });
      if (await handleGatewayError(res)) throw new Error("create failed");
    },
    onSuccess: () => {
      toast.success("Fondo creado");
      setNewName("");
      setCreateOpen(false);
      invalidateFunds();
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
  const connectMutation = useMutation({
    mutationFn: async () => {
      if (!editing || !connectCompanyId) return;
      const res = await fetch(REQUEST_CONNECTION_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: connectCompanyId, fund_id: editing.fund_id }),
      });
      if (await handleGatewayError(res)) throw new Error("connect failed");
    },
    onSuccess: () => {
      toast.success("Empresa conectada al portfolio");
      setConnectCompanyId("");
      invalidateFunds();
    },
  });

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
      toast.success("Empresa desconectada del portfolio");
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
      toast.success("Fondo eliminado");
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
    if (!newName.trim()) return toast.error("Nombre requerido");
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
          subtitle="Gestión de fondos y su portfolio de empresas."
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
                  header: "Miembros",
                  cell: (f) => <MembersCell members={users.filter((u) => u.fund_id === f.fund_id)} />,
                },
                {
                  header: "Portfolio",
                  cell: (f) =>
                    f.portfolio.length === 0 ? (
                      <span className="text-xs text-muted-foreground">Sin empresas asignadas</span>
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
                      {f.created_at ? new Date(f.created_at).toLocaleDateString("es-AR") : "—"}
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
                  description="Cuando se cree un fondo, va a aparecer acá."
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
        description="Se crea activo y sin usuarios ni portfolio todavía."
        onSubmit={create}
        submitLabel="Crear"
        busy={busy}
      >
        <Label className="text-xs">Nombre</Label>
        <Input value={newName} onChange={(e) => setNewName(e.target.value)} className="mt-1" />
      </FormDialog>

      <FormDialog
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title="Editar fondo"
        description="Cambiá su nombre y estado, gestioná el portfolio conectado o marcalo como cuenta demo."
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
          <Switch checked={editActive} onCheckedChange={setEditActive} />
        </div>
        <div className="flex items-center justify-between">
          <div>
            <Label className="text-sm">Cuenta demo</Label>
            <p className="text-xs text-muted-foreground">Para pruebas/demos — excluida de KPIs y actividad real.</p>
          </div>
          <Switch checked={editDemo} onCheckedChange={setEditDemo} />
        </div>
        <div>
          <Label className="text-xs">Empresas en el portfolio</Label>
          <div className="mt-2 max-h-48 overflow-y-auto border border-border rounded-md divide-y divide-border">
            {!currentFund || currentFund.portfolio.length === 0 ? (
              <EmptyState bordered={false} icon={Building2} title="Sin empresas conectadas." className="p-4" />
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
              <SelectTrigger className="h-9 flex-1">
                <SelectValue placeholder="Elegir empresa para conectar…" />
              </SelectTrigger>
              <SelectContent>
                {connectableCompanies.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-muted-foreground">No hay más empresas para conectar.</div>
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
              disabled={!connectCompanyId || connectMutation.isPending}
              onClick={() => connectMutation.mutate()}
            >
              <Link2 size={12} className="mr-1" /> Conectar
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            La conexión queda activa de inmediato, sin pasar por aprobación.
          </p>
        </div>
      </FormDialog>

      <ConfirmationDialog
        open={!!disconnectTarget}
        onOpenChange={(open) => !open && setDisconnectTarget(null)}
        title="Desconectar empresa"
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
        description="Esta acción no se puede deshacer. Los inversores asociados quedarán sin fondo asignado, pero no se eliminan."
        confirmLabel="Eliminar"
        variant="destructive"
        onConfirm={remove}
        busy={busy}
      />

      <ConfirmationDialog
        open={!!resendTarget}
        onOpenChange={(o) => !o && setResendTarget(null)}
        title={`¿Reenviar acceso a todos los miembros de ${resendTarget?.name}?`}
        description="Cada miembro activo de este fondo recibe un magic link real por email."
        confirmLabel="Reenviar"
        onConfirm={confirmResendAccess}
        busy={resendingAccess}
      />
    </AppLayout>
  );
}