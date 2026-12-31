import { useUrlPatch, useUrlState } from "@/hooks/useUrlState";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { BulkSelectionBar } from "@/components/admin/BulkSelectionBar";
import { ExportContactsDialog } from "@/components/admin/ExportContactsDialog";
import { DeletedMembersSection } from "@/components/team/DeletedMembersSection";
import { DataTable } from "@/components/DataTable";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { SkeletonSection } from "@/components/SkeletonSection";
import { EmptyState } from "@/components/EmptyState";
import { useAuth } from "@/contexts/AuthContext";
import { Badge, Button, IconButton, Switch, TextField } from "@/components/ds";
import { Label } from "@/components/ui/label";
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
import { Plus, Pencil, Trash2, Mail, Users as UsersIcon, Download } from "lucide-react";
import { EMAIL_FORMAT_MESSAGE, isValidEmailFormat } from "@/lib/email";
import { ownerDeactivationNote } from "@/lib/ownerSuccession";
import { GATEWAY_NETWORK_MESSAGE, gatewayFailureMessage, handleGatewayError } from "@/lib/adminGateway";
import { affectedSummary, BULK_ERROR_TOAST, namesList, runBulkRequests } from "@/lib/bulkDelete";
import { redirectToLogin } from "@/lib/navigation";
import { API_BASE_URL } from "@/lib/apiConfig";
import { useResendAccess } from "@/hooks/useResendAccess";
import { RESEND_USER_ACCESS_URL } from "@/lib/membership";
import { LoadError } from "@/components/LoadError";
import { errorStatus } from "@/lib/loadError";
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

// Celdas compactas (--space-2 de margen lateral) para que Usuarios entre en el contenedor sin scroll horizontal a 1440.
const COMPACT = { cellClassName: "px-2", headerClassName: "px-2" };

/** Qué pasa al desactivar una cuenta (verificado en manage-users `_update_user`, shared/auth_helpers.py y shared/owner_succession.py). */
function UserDeactivationConsequences({ ownerNote, bulkOwner }: { ownerNote?: string | null; bulkOwner?: boolean }) {
  return (
    <ul className="list-disc space-y-2 pl-5 text-base">
      <li>Se cierra su sesión y no puede entrar a la plataforma mientras la cuenta esté desactivada.</li>
      <li>No se elimina nada: la cuenta, su organización y sus datos se conservan. La puedes reactivar desde Editar.</li>
      {ownerNote && <li>{ownerNote}</li>}
      {bulkOwner && (
        <li>
          Si alguien es la única persona dueña activa de su startup o fondo y quedan otros miembros activos, el rol de dueño pasa al miembro activo más antiguo.
          Al reactivarla, vuelve como miembro.
        </li>
      )}
    </ul>
  );
}

export default function AdminUsers() {
  const { isAdmin, loading, email: currentEmail } = useAuth();
  const queryClient = useQueryClient();

  const { data: users = [], isLoading: usersLoading, error: usersError, refetch: refetchUsers } = useQuery({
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
  const [roleFilter, setRoleFilter] = useUrlState<"all" | Role>("role", "all", { allowed: ["all", "admin", "user", "investor"], replace: true, notice: (v) => `No reconocemos el rol "${v}". Mostramos todos.` });
  const [statusFilter, setStatusFilter] = useUrlState<"all" | "active" | "inactive">("status", "all", { allowed: ["all", "active", "inactive"], replace: true, notice: (v) => `No reconocemos el estado "${v}". Mostramos todos.` });
  // La ficha de startup y la de fondo enlazan por id (`?company=` y `?fund=`), no por nombre.
  const [companyFilter] = useUrlState<string>("company", "", { replace: true });
  const [fundFilter] = useUrlState<string>("fund", "", { replace: true });
  const patchUrl = useUrlPatch();
  // "Ver en Usuarios" llega con el correo en el estado del router: siembra el buscador sin escribirlo en la URL. Mientras
  // dura, lo que se edita en el buscador tampoco va a la URL; al vaciarlo vuelve el comportamiento de siempre.
  const [seededSearch, setSeededSearch] = useState<string | null>((useLocation().state as { userSearch?: string } | null)?.userSearch ?? null);
  const shownSearch = seededSearch ?? search;
  const changeSearch = (value: string) => (seededSearch === null ? setSearch(value) : setSeededSearch(value || null));
  const { data: companies = [], isSuccess: companiesLoaded } = useQuery({
    queryKey: ["admin-companies"],
    queryFn: async () => {
      const res = await fetch(LIST_COMPANIES_URL, { credentials: "include" });
      if (!res.ok) throw new Error("No se pudo cargar las startups");
      const data = await res.json();
      return (data.companies ?? []) as Company[];
    },
    enabled: isAdmin,
  });

  const { data: funds = [], isSuccess: fundsLoaded } = useQuery({
    queryKey: ["admin-funds"],
    queryFn: async () => {
      const res = await fetch(LIST_FUNDS_URL, { credentials: "include" });
      if (!res.ok) throw new Error("No se pudo cargar los fondos");
      const data = await res.json();
      return (data.funds ?? []) as Fund[];
    },
    enabled: isAdmin,
  });

  // Filtro por id: nombra la startup o el fondo; si el id no existe lo dice (solo cuando la lista de organizaciones cargó bien).
  const idFilterName = companyFilter
    ? companies.find((c) => c.company_id === companyFilter)?.name ?? null
    : fundFilter
      ? funds.find((f) => f.fund_id === fundFilter)?.name ?? null
      : null;
  // Un id que no existe no filtra: la lista queda completa y el aviso lo dice.
  const idFilterUnknown = (companyFilter ? companiesLoaded : fundFilter ? fundsLoaded : false) && idFilterName === null;
  // "3 usuarios, 2 activos": coherente con la tarjeta de la ficha, que cuenta solo las activas.
  const idFilterRows = users.filter((u) => (companyFilter ? u.company_id === companyFilter : fundFilter ? u.fund_id === fundFilter : false));
  const idFilterActive = idFilterRows.filter((u) => u.is_active).length;
  const idFilterCounts = usersLoading || usersError ? "" : ` (${idFilterRows.length} ${idFilterRows.length === 1 ? "usuario" : "usuarios"}, ${idFilterActive} ${idFilterActive === 1 ? "activo" : "activos"})`;
  const clearIdFilter = () => patchUrl({ company: null, fund: null }, { replace: true });

  const visibleUsers = useMemo(
    () =>
      users.filter((u) => {
        if (roleFilter !== "all" && u.role !== roleFilter) return false;
        if (statusFilter !== "all" && u.is_active !== (statusFilter === "active")) return false;
        if (companyFilter && !idFilterUnknown && u.company_id !== companyFilter) return false;
        if (fundFilter && !idFilterUnknown && u.fund_id !== fundFilter) return false;
        const q = shownSearch.trim().toLowerCase();
        if (!q) return true;
        return (u.full_name ?? "").toLowerCase().includes(q) || (u.email ?? "").toLowerCase().includes(q);
      }),
    [users, shownSearch, roleFilter, statusFilter, companyFilter, fundFilter, idFilterUnknown]
  );


  // is_demo vive en company/fund (Bloque 5), no en el usuario — se resuelve
  // acá para poder mostrar el badge "Demo" en la fila de usuario.
  const demoCompanyIds = useMemo(() => new Set(companies.filter((c) => c.is_demo).map((c) => c.company_id)), [companies]);
  const demoFundIds = useMemo(() => new Set(funds.filter((f) => f.is_demo).map((f) => f.fund_id)), [funds]);
  const isDemoUser = (u: User) =>
    (u.company_id && demoCompanyIds.has(u.company_id)) || (u.fund_id && demoFundIds.has(u.fund_id));

  const invalidateUsers = () => queryClient.invalidateQueries({ queryKey: ["admin-users"] });

  const [createOpen, setCreateOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [form, setForm] = useState<{ email: string; full_name: string; role: Role; company_id: string; fund_id: string; is_owner: boolean }>({
    email: "",
    full_name: "",
    role: "user",
    company_id: "",
    fund_id: "",
    is_owner: false,
  });
  const [editing, setEditing] = useState<User | null>(null);
  // La cuenta propia no cambia su rol ni se desactiva desde aquí (el servidor sigue siendo la autorización).
  const sameEmail = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
  const editingSelf = !!editing && sameEmail(editing.email, currentEmail);
  const activeAdminCount = users.filter((u) => u.role === "admin" && u.is_active).length;
  const [editForm, setEditForm] = useState<{ email: string; full_name: string; role: Role; company_id: string; fund_id: string; is_owner: boolean }>({
    email: "",
    full_name: "",
    role: "user",
    company_id: "",
    fund_id: "",
    is_owner: false,
  });
  const [editReactivate, setEditReactivate] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Desactivar pide confirmación con sus consecuencias, individual y en bloque (AUD-059).
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [confirmBulkDeactivate, setConfirmBulkDeactivate] = useState(false);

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
      if (await handleGatewayError(res, { mayBePartial: true })) {
        // Pudo quedar a medias: la lista se vuelve a leer para mostrar el estado real.
        invalidateUsers();
        return;
      }
      const data = (await res.json()) as { results: { id: string; success: boolean; error?: string }[] };
      const failed = data.results.filter((r) => !r.success);
      const okCount = data.results.length - failed.length;
      if (okCount > 0) toast.success(`${okCount} usuario${okCount === 1 ? "" : "s"} desactivado${okCount === 1 ? "" : "s"}`);
      if (failed.length > 0) {
        const nameOf = (id: string) => {
          const u = users.find((x) => x.user_id === id);
          return u ? u.full_name || u.email : "un usuario";
        };
        toast.error(
          failed
            .map((r) => `No pudimos desactivar a ${nameOf(r.id)}: ${(r.error ?? "vuelve a intentarlo").trim().replace(/[.\s]+$/, "")}.`)
            .join(" "),
          BULK_ERROR_TOAST,
        );
      }
      // Quedan seleccionados solo los que fallaron, para poder reintentar.
      setSelected(new Set(failed.map((r) => r.id)));
      invalidateUsers();
    } catch {
      toast.error(GATEWAY_NETWORK_MESSAGE("desactivar a las personas seleccionadas", { mayBePartial: true }), BULK_ERROR_TOAST);
      invalidateUsers();
    } finally {
      setConfirmBulkDeactivate(false);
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
        const names = namesList(failed.map((id) => { const u = users.find((x) => x.user_id === id); return u ? u.full_name || u.email : "un usuario"; }));
        toast.error(`No pudimos eliminar ${failed.length} usuario${failed.length === 1 ? "" : "s"}: ${names}. Vuelve a intentarlo.`, BULK_ERROR_TOAST);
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

  const [emailUnlocked, setEmailUnlocked] = useState(false);
  const editEmailRef = useRef<HTMLInputElement>(null);
  // Al desbloquear el correo el botón se desmonta: el foco pasa al campo y no se pierde (ADM-10).
  useEffect(() => {
    if (emailUnlocked) editEmailRef.current?.focus();
  }, [emailUnlocked]);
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
      const action = "guardar los cambios del usuario";
      let res: Response;
      try {
        res = await fetch(MANAGE_USERS_URL, {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      } catch {
        throw new Error(GATEWAY_NETWORK_MESSAGE(action));
      }
      const failure = await gatewayFailureMessage(res, action);
      if (failure) throw new Error(failure);
    },
    onError: (e: Error) => setEditError(e.message),
    onSuccess: () => {
      toast.success("Usuario actualizado");
      setEditing(null);
      invalidateUsers();
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: async (u: User) => {
      const action = "desactivar al usuario";
      let res: Response;
      try {
        res = await fetch(MANAGE_USERS_URL, {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_id: u.user_id, is_active: false }),
        });
      } catch {
        throw new Error(GATEWAY_NETWORK_MESSAGE(action));
      }
      const failure = await gatewayFailureMessage(res, action);
      if (failure) throw new Error(failure);
    },
    onError: (e: Error) => setEditError(e.message),
    onSuccess: () => {
      toast.success("Usuario desactivado");
      setEditing(null);
      invalidateUsers();
    },
  });

  const removeMutation = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const action = "eliminar al usuario";
      let res: Response;
      try {
        res = await fetch(MANAGE_USERS_URL, {
          method: "DELETE",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_id: editing.user_id }),
        });
      } catch {
        throw new Error(GATEWAY_NETWORK_MESSAGE(action));
      }
      const failure = await gatewayFailureMessage(res, action);
      if (failure) throw new Error(failure);
    },
    // Igual que Desactivar: el error queda visible dentro del formulario.
    onError: (e: Error) => {
      setEditError(e.message);
      setConfirmDelete(false);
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
    setEmailUnlocked(false);
    setEditError(null);
  };

  const update = () => {
    setEditError(null);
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
  const remove = () => removeMutation.mutate();

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  return (
    <AppLayout>
      <div className="page-container">
        <PageHeader
          title="Usuarios"
          subtitle="Gestión de usuarios y roles."
          action={
            <>
              <Button variant="secondary" onClick={() => setExportOpen(true)}>
                <Download aria-hidden="true" /> Exportar contactos
              </Button>
              <Button variant="primary" onClick={openCreate}>
                <Plus aria-hidden="true" /> Nuevo usuario
              </Button>
            </>
          }
          wrapActions
        />
        {exportOpen && <ExportContactsDialog selectedIds={[...selected]} onClose={() => setExportOpen(false)} />}

        <div className="mb-6 empty:hidden">
          <DeletedMembersSection audience="admin" />
        </div>

        <DataTableToolbar
          search={shownSearch}
          onSearchChange={changeSearch}
          searchPlaceholder="Buscar por nombre o correo…"
          filters={
            <>
              <Select value={roleFilter} onValueChange={(v: "all" | Role) => setRoleFilter(v)}>
                <SelectTrigger className="w-field-md" aria-label="Filtrar por rol"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los roles</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="user">Founder</SelectItem>
                  <SelectItem value="investor">Fondo</SelectItem>
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={(v: "all" | "active" | "inactive") => setStatusFilter(v)}>
                <SelectTrigger className="w-field-md" aria-label="Filtrar por estado"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los estados</SelectItem>
                  <SelectItem value="active">Activos</SelectItem>
                  <SelectItem value="inactive">Inactivos</SelectItem>
                </SelectContent>
              </Select>
            </>
          }
        />

        {/* Mientras la lista de organizaciones carga o si falló, no hay nombre que mostrar: sin aviso (como en Conexiones). */}
        {(companyFilter || fundFilter) && (companyFilter ? companiesLoaded : fundsLoaded) && (
          <p className="mb-4 flex flex-wrap items-center gap-2 text-base text-text-secondary" role="status">
            {idFilterUnknown
              ? `No encontramos ${companyFilter ? "esa startup" : "ese fondo"}.`
              : `Mostrando los usuarios de ${idFilterName}${idFilterCounts}.`}
            <Button size="sm" variant="ghost" onClick={clearIdFilter}>
              Quitar filtro
            </Button>
          </p>
        )}

        {usersLoading ? (
          <SkeletonSection rows={6} columns={8} />
        ) : usersError ? (
          <LoadError what="los usuarios" status={errorStatus(usersError)} onRetry={() => void refetchUsers()} forbiddenHint="Solo un admin puede verlos." />
        ) : (
          <DataTable
            selectable
            centerCells
            selectedKeys={selected}
            onSelectionChange={setSelected}
            columns={[
              {
                header: "Nombre",
                // Una sola línea por celda: nombres y correos largos se truncan (con title) para que la tabla entre en el contenedor sin scroll horizontal.
                ...COMPACT,
                cell: (u) => (
                  <span className="font-medium inline-flex max-w-field-md items-center gap-2">
                    <span className="truncate" title={u.full_name ?? undefined}>{u.full_name ?? "Sin dato"}</span>
                    {isDemoUser(u) && (
                      <Badge>Demo</Badge>
                    )}
                  </span>
                ),
              },
              { header: "Correo", ...COMPACT, cell: (u) => <span className="block max-w-field-md truncate text-text-secondary" title={u.email}>{u.email}</span> },
              { header: "Rol", ...COMPACT, cell: (u) => <RoleBadge role={u.role} isOwner={!!u.is_owner} /> },
              {
                header: "Startup / Fondo",
                ...COMPACT,
                cell: (u) => {
                  const org = u.role === "investor" ? (u.fund_name ?? "Sin dato") : (u.company_name ?? "Sin dato");
                  return (
                    <span className="block max-w-field-md truncate text-text-secondary" title={org}>
                      {org}
                    </span>
                  );
                },
              },
              { header: "Estado", ...COMPACT, cell: (u) => <StatusBadge isActive={u.is_active} /> },
              {
                header: "Se unió",
                cellClassName: "whitespace-nowrap px-2",
                headerClassName: "px-2",
                cell: (u) => (
                  <span className="text-xs text-text-secondary">
                    {u.created_at ? new Date(u.created_at).toLocaleDateString("es-AR") : "Sin dato"}
                  </span>
                ),
              },
              {
                header: "Último acceso",
                cellClassName: "whitespace-nowrap px-2",
                headerClassName: "px-2",
                cell: (u) => (
                  <span className="text-xs text-text-secondary">
                    {u.last_login_at ? new Date(u.last_login_at).toLocaleDateString("es-AR") : "Aún no ingresó"}
                  </span>
                ),
              },
              {
                header: "Acciones",
                align: "right",
                cellClassName: "whitespace-nowrap px-2",
                headerClassName: "px-2",
                cell: (u) => (
                  <div className="flex items-center justify-end gap-2">
                    <IconButton
                      size="sm"
                      variant="ghost"
                      onClick={() => setResendTarget(u)}
                      label={`Reenviar acceso a ${u.full_name ?? u.email}`}
                      title="Reenviar acceso"
                      icon={<Mail aria-hidden="true" />}
                    />
                    <Button size="sm" variant="ghost" onClick={() => openEdit(u)}>
                      <Pencil aria-hidden="true" /> Editar
                    </Button>
                  </div>
                ),
              },
            ]}
            rows={visibleUsers}
            rowKey={(u) => u.user_id}
            emptyLabel={
              users.length > 0 ? (
                <EmptyState
                  bordered={false}
                  icon={UsersIcon}
                  title="Ningún usuario coincide con el filtro."
                  description="Prueba con otro nombre, correo, rol o estado, o quita los filtros."
                  action={{ label: "Quitar filtros", onClick: () => { setSeededSearch(null); patchUrl({ q: null, role: null, status: null, company: null, fund: null }, { replace: true }); } }}
                />
              ) : (
                <EmptyState
                  bordered={false}
                  icon={UsersIcon}
                  title="No hay usuarios todavía."
                  description="Aquí verás quién entra a la plataforma, con su rol y su último acceso. Crea el primero para darle acceso."
                  action={{ label: "Crear usuario", onClick: openCreate }}
                />
              )
            }
          />
        )}

        {selected.size > 0 && (
          <BulkSelectionBar label={`${selected.size} usuario${selected.size === 1 ? "" : "s"} seleccionado${selected.size === 1 ? "" : "s"}${bulkTargetIds.length < selected.size ? ". Tu cuenta queda fuera." : ""}`}>
            <Button size="sm" variant="secondary" onClick={() => setConfirmBulkDeactivate(true)} disabled={bulkBusy || bulkTargetIds.length === 0}>
              Desactivar
            </Button>
            <Button size="sm" variant="danger" onClick={() => setConfirmBulkDelete(true)} disabled={bulkBusy || bulkTargetIds.length === 0}>
              Eliminar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())} disabled={bulkBusy}>
              Cancelar
            </Button>
          </BulkSelectionBar>
        )}
      </div>

      <FormDialog
        size="regular"
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Nuevo usuario"
        description="Elige el rol y, si corresponde, la startup o el fondo al que pertenece."
        onSubmit={create}
        submitLabel="Crear"
        busy={busy}
      >
        <TextField
          id="create-user-email"
          label="Correo"
          type="email"
          value={form.email}
          onChange={(e) => {
            setForm({ ...form, email: e.target.value });
            setCreateEmailError(null);
          }}
          error={createEmailError ? <span role="alert">{createEmailError}</span> : undefined}
        />
        <TextField id="create-user-name" label="Nombre completo" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
        <div>
          <Label htmlFor="create-user-rol">Rol</Label>
          <Select value={form.role} onValueChange={(v: Role) => setForm({ ...form, role: v })}>
            <SelectTrigger id="create-user-rol" className="mt-2"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="user">Founder</SelectItem>
              <SelectItem value="investor">Fondo</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {form.role === "user" && (
          <div>
            <Label htmlFor="create-user-startup">Startup</Label>
            <Select value={form.company_id} onValueChange={(v) => setForm({ ...form, company_id: v })}>
              <SelectTrigger id="create-user-startup" className="mt-2"><SelectValue placeholder="Seleccionar startup" /></SelectTrigger>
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
            <Label htmlFor="create-user-fondo">Fondo</Label>
            <Select value={form.fund_id} onValueChange={(v) => setForm({ ...form, fund_id: v })}>
              <SelectTrigger id="create-user-fondo" className="mt-2"><SelectValue placeholder="Seleccionar fondo" /></SelectTrigger>
              <SelectContent>
                {funds.map((f) => (
                  <SelectItem key={f.fund_id} value={f.fund_id}>{f.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {form.role !== "admin" && (
          <Switch
            id="form-owner"
            label={form.role === "investor" ? "Dueño del fondo" : "Dueño de la startup"}
            hint={
              form.role === "investor"
                ? "Puede completar el perfil, invitar a su equipo y gestionar las conexiones del fondo."
                : "Puede completar el perfil, invitar a su equipo y compartir con fondos."
            }
            checked={form.is_owner}
            onCheckedChange={(v) => setForm({ ...form, is_owner: v })}
          />
        )}
        <Switch id="create-send-access" label="Enviar acceso por correo ahora" checked={sendAccessNow} onCheckedChange={setSendAccessNow} />
      </FormDialog>

      <FormDialog
        size="regular"
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title="Editar usuario"
        description="Cambia sus datos, reasigna su rol o muévelo de startup/fondo."
        busy={busy}
        error={editError}
        onOpenAutoFocus={(e) => {
          // Sin esto Radix enfoca y selecciona el correo: una tecla lo reemplazaría (ADM-10).
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)} disabled={busy}>Cancelar</Button>
            <Button variant="primary" onClick={update} disabled={busy}>Guardar</Button>
          </>
        }
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <TextField
            ref={editEmailRef}
            className="min-w-0 flex-1"
            label="Correo"
            type="email"
            value={editForm.email}
            readOnly={!emailUnlocked}
            hint={emailUnlocked ? "Cambiar el correo cambia con qué dirección ingresa esta persona." : undefined}
            onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
          />
          {!emailUnlocked && (
            <Button className="w-full sm:w-auto" variant="secondary" onClick={() => setEmailUnlocked(true)} disabled={busy}>Cambiar correo</Button>
          )}
        </div>
        <TextField label="Nombre completo" value={editForm.full_name} onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })} />
        <div>
          <Label htmlFor="edit-user-rol">Rol</Label>
          <Select value={editForm.role} onValueChange={(v: Role) => setEditForm({ ...editForm, role: v })} disabled={editingSelf}>
            <SelectTrigger id="edit-user-rol" className="mt-2" aria-describedby={editingSelf ? "edit-user-self-note" : undefined}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="user">Founder</SelectItem>
              <SelectItem value="investor">Fondo</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {editingSelf && (
          <p id="edit-user-self-note" className="text-sm text-text-secondary">
            {activeAdminCount <= 1
              ? "Eres el único admin: para cambiar tu rol, primero da de alta a otra persona admin."
              : "Tu propio rol y tu cuenta solo los puede cambiar otra persona admin."}
          </p>
        )}
        {editForm.role === "user" && (
          <div>
            <Label htmlFor="edit-user-startup">Startup</Label>
            <Select value={editForm.company_id} onValueChange={(v) => setEditForm({ ...editForm, company_id: v })}>
              <SelectTrigger id="edit-user-startup" className="mt-2"><SelectValue placeholder="Seleccionar startup" /></SelectTrigger>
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
            <Label htmlFor="edit-user-fondo">Fondo</Label>
            <Select value={editForm.fund_id} onValueChange={(v) => setEditForm({ ...editForm, fund_id: v })}>
              <SelectTrigger id="edit-user-fondo" className="mt-2"><SelectValue placeholder="Seleccionar fondo" /></SelectTrigger>
              <SelectContent>
                {funds.map((f) => (
                  <SelectItem key={f.fund_id} value={f.fund_id}>{f.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {editForm.role !== "admin" && (
          <Switch
            id="editForm-owner"
            label={editForm.role === "investor" ? "Dueño del fondo" : "Dueño de la startup"}
            hint={
              editForm.role === "investor"
                ? "Puede completar el perfil, invitar a su equipo y gestionar las conexiones del fondo."
                : "Puede completar el perfil, invitar a su equipo y compartir con fondos."
            }
            checked={editForm.is_owner}
            onCheckedChange={(v) => setEditForm({ ...editForm, is_owner: v })}
          />
        )}
        {editing && !editing.is_active && (
          <Switch label="Reactivar" checked={editReactivate} onCheckedChange={setEditReactivate} aria-label="Reactivar usuario" />
        )}
        {editing && !editingSelf && (
          <section aria-labelledby="edit-user-danger" className="space-y-3 border-t border-border pt-4">
            <h3 id="edit-user-danger" className="text-base font-medium text-text">Zona de peligro</h3>
            <div className="flex flex-wrap gap-3">
              {editing.is_active && (
                <Button variant="secondary" onClick={() => setConfirmDeactivate(true)} disabled={busy}>
                  Desactivar
                </Button>
              )}
              <Button variant="danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
                Eliminar
              </Button>
            </div>
          </section>
        )}
      </FormDialog>

      <ConfirmationDialog
        open={confirmDeactivate}
        onOpenChange={setConfirmDeactivate}
        title={`¿Desactivar a ${editing?.full_name || editing?.email || "este usuario"}?`}
        description="Revisa qué cambia antes de confirmar."
        confirmLabel="Desactivar"
        busyLabel="Desactivando…"
        onConfirm={() => {
          if (!editing) return;
          setEditError(null);
          deactivateMutation.mutate(editing, { onSettled: () => setConfirmDeactivate(false) });
        }}
        busy={deactivateMutation.isPending}
      >
        <UserDeactivationConsequences ownerNote={editing ? ownerDeactivationNote(users, editing) : null} />
      </ConfirmationDialog>

      <ConfirmationDialog
        open={confirmBulkDeactivate}
        onOpenChange={setConfirmBulkDeactivate}
        title={`¿Desactivar ${bulkTargetIds.length} usuario${bulkTargetIds.length === 1 ? "" : "s"}?`}
        description={`${affectedSummary(users.filter((u) => bulkTargetIds.includes(u.user_id)).map((u) => u.full_name || u.email), "desactivar")} Para cada persona:`}
        confirmLabel="Desactivar"
        busyLabel="Desactivando…"
        onConfirm={bulkDeactivate}
        busy={bulkBusy}
      >
        <UserDeactivationConsequences bulkOwner={users.some((u) => bulkTargetIds.includes(u.user_id) && u.is_owner)} />
      </ConfirmationDialog>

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
        description={`${affectedSummary(users.filter((u) => bulkTargetIds.includes(u.user_id)).map((u) => u.full_name || u.email))} Esta acción no se puede deshacer.`}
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