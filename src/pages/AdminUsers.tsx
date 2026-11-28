import { useUrlState } from "@/hooks/useUrlState";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { SkeletonSection } from "@/components/SkeletonSection";
import { EmptyState } from "@/components/EmptyState";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { FormDialog } from "@/components/FormDialog";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { StatusBadge } from "@/components/StatusBadge";
import { RoleBadge } from "@/components/RoleBadge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Link2, Users as UsersIcon } from "lucide-react";
import { EMAIL_FORMAT_MESSAGE, isValidEmailFormat } from "@/lib/email";
import { handleGatewayError } from "@/lib/adminGateway";
import { runBulkRequests } from "@/lib/bulkDelete";
import { redirectToLogin } from "@/lib/navigation";
import { API_BASE_URL } from "@/lib/apiConfig";
import { useResendAccess } from "@/hooks/useResendAccess";
import { RESEND_USER_ACCESS_URL } from "@/lib/membership";
import { LoadingState } from "@/components/LoadingState";

const LIST_USERS_URL = `${API_BASE_URL}/list-users`;
const MANAGE_USERS_URL = `${API_BASE_URL}/manage-users`;
const LIST_COMPANIES_URL = `${API_BASE_URL}/list-companies`;
const LIST_FUNDS_URL = `${API_BASE_URL}/list-funds`;

type Role = "admin" | "user" | "investor";

type User = {
  user_id: string;
  email: string;
  full_name: string | null;
  role: Role;
  company_id: string | null;
  company_name: string | null;
  fund_id: string | null;
  fund_name: string | null;
  is_owner?: boolean;
  is_active: boolean;
  // Confirmado y desplegado 2026-09-21 (Bloque 3) — last_login_at en null
  // es normal para cuentas viejas que no volvieron a loguearse desde que se
  // agregó el campo, no es un bug.
  created_at: string | null;
  last_login_at: string | null;
};

type Company = { company_id: string; name: string; is_demo?: boolean };
type Fund = { fund_id: string; name: string; is_demo?: boolean };

export default function AdminUsers() {
  const { isAdmin, loading, email: currentEmail } = useAuth();
  const queryClient = useQueryClient();

  const { data: users = [], isLoading: usersLoading } = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const res = await fetch(LIST_USERS_URL, { credentials: "include" });
      if (await handleGatewayError(res)) throw new Error("No se pudo cargar usuarios");
      const data = await res.json();
      return (data.users ?? []) as User[];
    },
    enabled: isAdmin,
  });

  const [search, setSearch] = useUrlState<string>("q", "", { replace: true });
  const [roleFilter, setRoleFilter] = useUrlState<"all" | Role>("rol", "all", { allowed: ["all", "admin", "user", "investor"], replace: true, notice: (v) => `No reconocemos el rol "${v}". Mostramos todos.` });
  const visibleUsers = useMemo(
    () =>
      users.filter((u) => {
        if (roleFilter !== "all" && u.role !== roleFilter) return false;
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return (u.full_name ?? "").toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
      }),
    [users, search, roleFilter]
  );

  const { data: companies = [] } = useQuery({
    queryKey: ["admin-companies"],
    queryFn: async () => {
      const res = await fetch(LIST_COMPANIES_URL, { credentials: "include" });
      if (!res.ok) return [] as Company[];
      const data = await res.json();
      return (data.companies ?? []) as Company[];
    },
    enabled: isAdmin,
  });

  const { data: funds = [] } = useQuery({
    queryKey: ["admin-funds"],
    queryFn: async () => {
      const res = await fetch(LIST_FUNDS_URL, { credentials: "include" });
      if (!res.ok) return [] as Fund[];
      const data = await res.json();
      return (data.funds ?? []) as Fund[];
    },
    enabled: isAdmin,
  });

  // is_demo vive en company/fund (Bloque 5), no en el usuario — se resuelve
  // acá para poder mostrar el badge "Demo" en la fila de usuario.
  const demoCompanyIds = useMemo(() => new Set(companies.filter((c) => c.is_demo).map((c) => c.company_id)), [companies]);
  const demoFundIds = useMemo(() => new Set(funds.filter((f) => f.is_demo).map((f) => f.fund_id)), [funds]);
  const isDemoUser = (u: User) =>
    (u.company_id && demoCompanyIds.has(u.company_id)) || (u.fund_id && demoFundIds.has(u.fund_id));

  const invalidateUsers = () => queryClient.invalidateQueries({ queryKey: ["admin-users"] });

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<{ email: string; full_name: string; role: Role; company_id: string; fund_id: string; is_owner: boolean }>({
    email: "",
    full_name: "",
    role: "user",
    company_id: "",
    fund_id: "",
    is_owner: false,
  });
  const [editing, setEditing] = useState<User | null>(null);
  const [editForm, setEditForm] = useState<{ email: string; full_name: string; role: Role; company_id: string; fund_id: string; is_owner: boolean }>({
    email: "",
    full_name: "",
    role: "user",
    company_id: "",
    fund_id: "",
    is_owner: false,
  });
  const [editReactivate, setEditReactivate] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Acciones en bloque (Fase 8 del plan de Admin). Desactivar usa el batch
  // real confirmado 2026-09-21 (Bloque 8: PATCH manage-users con user_ids +
  // is_active, devuelve {results:[{id,success,error?}]} — nunca se asume
  // éxito total solo por el 200, se revisa results fila por fila). Eliminar
  // va una petición por elemento (el batch NO cubre delete) y se cuenta cada respuesta.
  // Nunca incluye la propia cuenta del admin logueado, mismo criterio que ya
  // aplica "Eliminar" fila por fila (editing.email !== currentEmail).
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const bulkTargetIds = useMemo(
    () => Array.from(selected).filter((id) => users.find((u) => u.user_id === id)?.email !== currentEmail),
    [selected, users, currentEmail]
  );
  const bulkDeactivate = async () => {
    setBulkBusy(true);
    try {
      const res = await fetch(MANAGE_USERS_URL, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_ids: bulkTargetIds, is_active: false }),
      });
      if (await handleGatewayError(res)) return;
      const data = (await res.json()) as { results: { id: string; success: boolean; error?: string }[] };
      const failed = data.results.filter((r) => !r.success);
      const okCount = data.results.length - failed.length;
      if (okCount > 0) toast.success(`${okCount} usuario${okCount === 1 ? "" : "s"} desactivado${okCount === 1 ? "" : "s"}`);
      if (failed.length > 0) toast.error(`${failed.length} no se pudo${failed.length === 1 ? "" : "n"} desactivar`);
      setSelected(new Set());
      invalidateUsers();
    } catch {
      toast.error("No se pudo desactivar el bloque completo");
    } finally {
      setBulkBusy(false);
    }
  };
  const bulkDelete = async () => {
    setBulkBusy(true);
    try {
      const { ok, failed, sessionExpired } = await runBulkRequests(bulkTargetIds, (user_id) =>
        fetch(MANAGE_USERS_URL, {
          method: "DELETE",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_id }),
        }),
      );
      if (ok.length > 0) toast.success(`${ok.length} usuario${ok.length === 1 ? "" : "s"} eliminado${ok.length === 1 ? "" : "s"}`);
      if (failed.length > 0) {
        const names = failed.map((id) => users.find((u) => u.user_id === id)?.email ?? id).join(", ");
        toast.error(`No pudimos eliminar ${failed.length} usuario${failed.length === 1 ? "" : "s"}: ${names}. Vuelve a intentarlo.`);
      }
      // Quedan seleccionados solo los que fallaron, para poder reintentar.
      setSelected(new Set(failed));
      setConfirmBulkDelete(false);
      invalidateUsers();
      if (sessionExpired) redirectToLogin();
    } finally {
      setBulkBusy(false);
    }
  };

  // Reenviar acceso (Fase 6, backend confirmado 2026-09-21) — un solo
  // ConfirmationDialog reusado para el caso "un usuario puntual" de esta
  // pantalla.
  const { resendAccess, sending: resendingAccess } = useResendAccess();
  const [resendTarget, setResendTarget] = useState<User | null>(null);
  const confirmResendAccess = async () => {
    if (!resendTarget) return;
    const ok = await resendAccess({ user_id: resendTarget.user_id }, resendTarget.email);
    if (ok) setResendTarget(null);
  };

  const [createEmailError, setCreateEmailError] = useState<string | null>(null);
  const [sendAccessNow, setSendAccessNow] = useState(true);

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(MANAGE_USERS_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.email.trim(),
          full_name: form.full_name.trim(),
          role: form.role,
          company_id: form.role === "user" ? form.company_id : null,
          fund_id: form.role === "investor" ? form.fund_id : null,
          ...(form.role !== "admin" && form.is_owner ? { is_owner: true } : {}),
        }),
      });
      if (await handleGatewayError(res)) throw new Error("create failed");
      const created = (await res.json().catch(() => null)) as { user_id?: string } | null;
      const email = form.email.trim();
      if (!sendAccessNow) return { email, access: "skipped" as const };
      // El usuario ya existe: si el envío falla no se vuelve a crear, se avisa y se reenvía desde la lista.
      try {
        const r = await fetch(RESEND_USER_ACCESS_URL, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_id: created?.user_id }),
        });
        const data = r.ok ? ((await r.json().catch(() => null)) as { sent?: string[] } | null) : null;
        return { email, access: data?.sent && data.sent.length > 0 ? ("sent" as const) : ("failed" as const) };
      } catch {
        return { email, access: "failed" as const };
      }
    },
    onSuccess: (result) => {
      if (result.access === "sent") toast.success(`Usuario creado. Enviamos el acceso a ${result.email}. El enlace es de un solo uso y vence en 7 días.`);
      else if (result.access === "failed") toast.error("Usuario creado, el acceso no se envió. Reenvíalo desde la lista.");
      else toast.success("Usuario creado");
      setCreateOpen(false);
      invalidateUsers();
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const body: Record<string, unknown> = {
        user_id: editing.user_id,
        email: editForm.email.trim(),
        full_name: editForm.full_name.trim(),
        role: editForm.role,
        company_id: editForm.role === "user" ? editForm.company_id || null : null,
        fund_id: editForm.role === "investor" ? editForm.fund_id || null : null,
      };
      if (editForm.role !== "admin" && editForm.is_owner !== !!editing.is_owner) {
        body.is_owner = editForm.is_owner;
      }
      if (!editing.is_active && editReactivate) {
        body.is_active = true;
      }
      const res = await fetch(MANAGE_USERS_URL, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (await handleGatewayError(res)) throw new Error("update failed");
    },
    onSuccess: () => {
      toast.success("Usuario actualizado");
      setEditing(null);
      invalidateUsers();
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: async (u: User) => {
      const res = await fetch(MANAGE_USERS_URL, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: u.user_id, is_active: false }),
      });
      if (await handleGatewayError(res)) throw new Error("deactivate failed");
    },
    onSuccess: () => {
      toast.success("Usuario desactivado");
      setEditing(null);
      invalidateUsers();
    },
  });

  const removeMutation = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const res = await fetch(MANAGE_USERS_URL, {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: editing.user_id }),
      });
      if (await handleGatewayError(res)) throw new Error("delete failed");
    },
    onSuccess: () => {
      toast.success("Usuario eliminado");
      setConfirmDelete(false);
      setEditing(null);
      invalidateUsers();
    },
  });

  const busy =
    createMutation.isPending || updateMutation.isPending || deactivateMutation.isPending || removeMutation.isPending;

  const openCreate = () => {
    setForm({ email: "", full_name: "", role: "user", company_id: "", fund_id: "", is_owner: false });
    setSendAccessNow(true);
    setCreateEmailError(null);
    setCreateOpen(true);
  };

  const create = () => {
    if (!form.email.trim() || !form.full_name.trim()) {
      return toast.error("El correo y el nombre son obligatorios");
    }
    if (!isValidEmailFormat(form.email)) {
      setCreateEmailError(EMAIL_FORMAT_MESSAGE);
      return;
    }
    if (form.role === "user" && !form.company_id) {
      return toast.error("Startup requerida");
    }
    if (form.role === "investor" && !form.fund_id) {
      return toast.error("Fondo requerido");
    }
    createMutation.mutate();
  };

  const openEdit = (u: User) => {
    setEditing(u);
    setEditForm({
      email: u.email ?? "",
      full_name: u.full_name ?? "",
      role: u.role,
      company_id: u.company_id ?? "",
      fund_id: u.fund_id ?? "",
      is_owner: !!u.is_owner,
    });
    setEditReactivate(false);
  };

  const update = () => {
    if (!isValidEmailFormat(editForm.email)) {
      return toast.error(EMAIL_FORMAT_MESSAGE);
    }
    if (editForm.role === "user" && !editForm.company_id) {
      return toast.error("Startup requerida");
    }
    if (editForm.role === "investor" && !editForm.fund_id) {
      return toast.error("Fondo requerido");
    }
    updateMutation.mutate();
  };
  const deactivate = (u: User) => deactivateMutation.mutate(u);
  const remove = () => removeMutation.mutate();

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto px-8 py-12">
        <PageHeader
          title="Usuarios"
          subtitle="Gestión de usuarios y roles."
          action={
            <>
              <Button onClick={openCreate}>
                <Plus size={14} className="mr-1" /> Nuevo usuario
              </Button>
            </>
          }
        />

        <DataTableToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Buscar por nombre o correo…"
          filters={
            <Select value={roleFilter} onValueChange={(v: "all" | Role) => setRoleFilter(v)}>
              <SelectTrigger className="w-40 h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los roles</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
                <SelectItem value="user">Usuario</SelectItem>
                <SelectItem value="investor">Inversor</SelectItem>
              </SelectContent>
            </Select>
          }
        />

        {selected.size > 0 && (
          <div className="flex items-center gap-3 rounded-lg border border-primary/30 bg-primary-subtle px-4 py-2.5 mb-3">
            <span className="text-sm font-medium text-primary-dark flex-1">
              {selected.size} usuario{selected.size === 1 ? "" : "s"} seleccionado{selected.size === 1 ? "" : "s"}
            </span>
            <Button size="sm" variant="outline" onClick={bulkDeactivate} disabled={bulkBusy || bulkTargetIds.length === 0}>
              Desactivar
            </Button>
            <Button size="sm" variant="destructive" onClick={() => setConfirmBulkDelete(true)} disabled={bulkBusy || bulkTargetIds.length === 0}>
              Eliminar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())} disabled={bulkBusy}>
              Cancelar
            </Button>
          </div>
        )}

        {usersLoading ? (
          <SkeletonSection rows={6} columns={8} />
        ) : (
          <DataTable
            selectable
            selectedKeys={selected}
            onSelectionChange={setSelected}
            columns={[
              {
                header: "Nombre",
                cell: (u) => (
                  <span className="font-medium inline-flex items-center gap-1.5">
                    {u.full_name ?? "Sin dato"}
                    {isDemoUser(u) && (
                      <span className="text-[0.6875rem] font-medium uppercase tracking-wide px-1.5 py-0.5 rounded-full bg-teal-subtle text-teal-dark">
                        Demo
                      </span>
                    )}
                  </span>
                ),
              },
              { header: "Correo", cell: (u) => <span className="text-muted-foreground">{u.email}</span> },
              { header: "Rol", cell: (u) => <RoleBadge role={u.role} /> },
              {
                header: "Startup / Fondo",
                cell: (u) => (
                  <span className="text-muted-foreground">
                    {u.role === "investor" ? (u.fund_name ?? "Sin dato") : (u.company_name ?? "Sin dato")}
                  </span>
                ),
              },
              { header: "Estado", cell: (u) => <StatusBadge isActive={u.is_active} /> },
              {
                header: "Se unió",
                cell: (u) => (
                  <span className="text-xs text-muted-foreground">
                    {u.created_at ? new Date(u.created_at).toLocaleDateString("es-AR") : "Sin dato"}
                  </span>
                ),
              },
              {
                header: "Último acceso",
                cell: (u) => (
                  <span className="text-xs text-muted-foreground">
                    {u.last_login_at ? new Date(u.last_login_at).toLocaleDateString("es-AR") : "Aún no ingresó"}
                  </span>
                ),
              },
              {
                header: "Acciones",
                align: "right",
                cellClassName: "whitespace-nowrap",
                cell: (u) => (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setResendTarget(u)}
                      aria-label={`Reenviar acceso a ${u.full_name ?? u.email}`}
                      title="Reenviar acceso"
                    >
                      <Link2 size={12} />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => openEdit(u)}>
                      <Pencil size={12} className="mr-1" /> Editar
                    </Button>
                  </>
                ),
              },
            ]}
            rows={visibleUsers}
            rowKey={(u) => u.user_id}
            emptyLabel={
              <EmptyState
                bordered={false}
                icon={UsersIcon}
                title={search || roleFilter !== "all" ? "Ningún usuario coincide con el filtro." : "No hay usuarios todavía."}
                description={
                  search || roleFilter !== "all"
                    ? "Prueba con otro nombre, correo o rol."
                    : "Cuando se cree un usuario, va a aparecer aquí."
                }
                action={{ label: "Nuevo usuario", onClick: openCreate }}
              />
            }
          />
        )}
      </div>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Nuevo usuario"
        description="Elige el rol y, si corresponde, la startup o el fondo al que pertenece."
        onSubmit={create}
        submitLabel="Crear"
        busy={busy}
      >
        <div>
          <Label htmlFor="create-user-email" className="text-xs">Correo</Label>
          <Input
            id="create-user-email"
            type="email"
            value={form.email}
            onChange={(e) => {
              setForm({ ...form, email: e.target.value });
              setCreateEmailError(null);
            }}
            aria-invalid={createEmailError ? true : undefined}
            aria-describedby={createEmailError ? "create-user-email-error" : undefined}
            className="mt-1"
          />
          {createEmailError && (
            <p id="create-user-email-error" role="alert" className="mt-1 text-xs text-destructive-dark">
              {createEmailError}
            </p>
          )}
        </div>
        <div>
          <Label htmlFor="create-user-name" className="text-xs">Nombre completo</Label>
          <Input id="create-user-name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="mt-1" />
        </div>
        <div>
          <Label className="text-xs">Rol</Label>
          <Select value={form.role} onValueChange={(v: Role) => setForm({ ...form, role: v })}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="user">Usuario</SelectItem>
              <SelectItem value="investor">Inversor</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {form.role === "user" && (
          <div>
            <Label className="text-xs">Startup</Label>
            <Select value={form.company_id} onValueChange={(v) => setForm({ ...form, company_id: v })}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Seleccionar startup" /></SelectTrigger>
              <SelectContent>
                {companies.map((c) => (
                  <SelectItem key={c.company_id} value={c.company_id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {form.role === "investor" && (
          <div>
            <Label className="text-xs">Fondo</Label>
            <Select value={form.fund_id} onValueChange={(v) => setForm({ ...form, fund_id: v })}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Seleccionar fondo" /></SelectTrigger>
              <SelectContent>
                {funds.map((f) => (
                  <SelectItem key={f.fund_id} value={f.fund_id}>{f.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {form.role !== "admin" && (
          <div className="flex items-start gap-3">
            <Switch
              id="form-owner"
              checked={form.is_owner}
              onCheckedChange={(v) => setForm({ ...form, is_owner: v })}
              aria-label={form.role === "investor" ? "Dueño del fondo" : "Dueño de la startup"}
            />
            <div>
              <Label htmlFor="form-owner" className="text-sm">{form.role === "investor" ? "Dueño del fondo" : "Dueño de la startup"}</Label>
              <p className="text-xs text-muted-foreground">
                {form.role === "investor"
                  ? "Puede completar el perfil, invitar a su equipo y gestionar las conexiones del fondo."
                  : "Puede completar el perfil, invitar a su equipo y compartir con fondos."}
              </p>
            </div>
          </div>
        )}
        <div className="flex items-center gap-3">
          <Switch id="create-send-access" checked={sendAccessNow} onCheckedChange={setSendAccessNow} aria-label="Enviar acceso por correo ahora" />
          <Label htmlFor="create-send-access" className="text-sm">Enviar acceso por correo ahora</Label>
        </div>
      </FormDialog>

      <FormDialog
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title="Editar usuario"
        description="Cambia sus datos, reasigna su rol o muévelo de startup/fondo."
        footerClassName="sm:justify-between gap-2"
        footer={
          <>
            <div className="flex gap-2">
              {editing && editing.email !== currentEmail && (
                <Button variant="destructive" onClick={() => setConfirmDelete(true)} disabled={busy}>
                  <Trash2 size={14} className="mr-1" /> Eliminar
                </Button>
              )}
              {editing?.is_active && (
                <Button variant="outline" onClick={() => deactivate(editing)} disabled={busy}>
                  Desactivar
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
              <Button onClick={update} disabled={busy}>Guardar</Button>
            </div>
          </>
        }
      >
        <div>
          <Label className="text-xs">Correo</Label>
          <Input
            type="email"
            value={editForm.email}
            onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
            className="mt-1"
          />
        </div>
        <div>
          <Label className="text-xs">Nombre completo</Label>
          <Input
            value={editForm.full_name}
            onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
            className="mt-1"
          />
        </div>
        <div>
          <Label className="text-xs">Rol</Label>
          <Select value={editForm.role} onValueChange={(v: Role) => setEditForm({ ...editForm, role: v })}>
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="user">Usuario</SelectItem>
              <SelectItem value="investor">Inversor</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {editForm.role === "user" && (
          <div>
            <Label className="text-xs">Startup</Label>
            <Select value={editForm.company_id} onValueChange={(v) => setEditForm({ ...editForm, company_id: v })}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Seleccionar startup" /></SelectTrigger>
              <SelectContent>
                {companies.map((c) => (
                  <SelectItem key={c.company_id} value={c.company_id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {editForm.role === "investor" && (
          <div>
            <Label className="text-xs">Fondo</Label>
            <Select value={editForm.fund_id} onValueChange={(v) => setEditForm({ ...editForm, fund_id: v })}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Seleccionar fondo" /></SelectTrigger>
              <SelectContent>
                {funds.map((f) => (
                  <SelectItem key={f.fund_id} value={f.fund_id}>{f.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {editForm.role !== "admin" && (
          <div className="flex items-start gap-3">
            <Switch
              id="editForm-owner"
              checked={editForm.is_owner}
              onCheckedChange={(v) => setEditForm({ ...editForm, is_owner: v })}
              aria-label={editForm.role === "investor" ? "Dueño del fondo" : "Dueño de la startup"}
            />
            <div>
              <Label htmlFor="editForm-owner" className="text-sm">{editForm.role === "investor" ? "Dueño del fondo" : "Dueño de la startup"}</Label>
              <p className="text-xs text-muted-foreground">
                {editForm.role === "investor"
                  ? "Puede completar el perfil, invitar a su equipo y gestionar las conexiones del fondo."
                  : "Puede completar el perfil, invitar a su equipo y compartir con fondos."}
              </p>
            </div>
          </div>
        )}
        {editing && !editing.is_active && (
          <div className="flex items-center justify-between">
            <Label className="text-sm">Reactivar</Label>
            <Switch checked={editReactivate} onCheckedChange={setEditReactivate} aria-label="Reactivar usuario" />
          </div>
        )}
      </FormDialog>

      <ConfirmationDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`¿Eliminar ${editing?.full_name ?? editing?.email}?`}
        description="Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        variant="destructive"
        onConfirm={remove}
        busy={busy}
      />

      <ConfirmationDialog
        open={confirmBulkDelete}
        onOpenChange={setConfirmBulkDelete}
        title={`¿Eliminar ${bulkTargetIds.length} usuario${bulkTargetIds.length === 1 ? "" : "s"}?`}
        description="Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        variant="destructive"
        onConfirm={bulkDelete}
        busy={bulkBusy}
      />

      <ConfirmationDialog
        open={!!resendTarget}
        onOpenChange={(o) => !o && setResendTarget(null)}
        title={`¿Reenviar acceso a ${resendTarget?.full_name ?? resendTarget?.email}?`}
        description={`Enviaremos un nuevo acceso a ${resendTarget?.email ?? ""}. El anterior dejará de servir. El nuevo es de un solo uso y vence en 7 días.`}
        confirmLabel="Reenviar"
        onConfirm={confirmResendAccess}
        busy={resendingAccess}
      />
    </AppLayout>
  );
}