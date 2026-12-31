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
import { MembersCell } from "@/components/admin/MembersCell";
import { BulkSelectionBar } from "@/components/admin/BulkSelectionBar";
import { OwnerMissingNote } from "@/components/admin/OwnerMissingNote";
import { TablePagination } from "@/components/admin/TablePagination";
import { useTablePage } from "@/hooks/useTablePage";
import { useAuth } from "@/contexts/AuthContext";
import { Badge, Button, IconButton, Switch, TextField } from "@/components/ds";
import { Input } from "@/components/ui/input";
import { FormDialog } from "@/components/FormDialog";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { StatusBadge } from "@/components/StatusBadge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Building2, Mail } from "lucide-react";
import { GATEWAY_NETWORK_MESSAGE, gatewayFailureMessage, handleGatewayError } from "@/lib/adminGateway";
import { OrgConsequencesList } from "@/components/admin/OrgConsequencesList";
import {
  BULK_INACTIVE_KEEP_DATE,
  bulkAllInactiveText,
  OTHER_CHANGES_NOT_SAVED,
  bulkDeactivateFailedNotice,
  bulkDeactivatedNotice,
  bulkRemovedNotice,
  orgAlreadyInactiveText,
  orgDeactivatedNotice,
  orgRemovedNotice,
} from "@/lib/orgDeactivation";
import { affectedSummary, BULK_ERROR_TOAST, runBulkRequests } from "@/lib/bulkDelete";
import { API_BASE_URL } from "@/lib/apiConfig";
import { useResendAccess } from "@/hooks/useResendAccess";
import { LoadError } from "@/components/LoadError";
import { assertOk, errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { useSessionExpiredRedirect } from "@/hooks/useSessionExpiredRedirect";
import { LoadingState } from "@/components/LoadingState";
import { FormField } from "@/components/FormField";
import { PlanSourceFields } from "@/components/admin/PlanSourceFields";
import { buildCompanyPlanField, emptySourceForm, validateSourceForm, type SourceFormState } from "@/lib/planForms";
import { PLAN_LABELS, todayIso, type PlanTier } from "@/lib/plans";
import { redirectToLogin } from "@/lib/navigation";

const LIST_COMPANIES_URL = `${API_BASE_URL}/list-companies`;
const MANAGE_COMPANIES_URL = `${API_BASE_URL}/manage-companies`;
const LIST_USERS_URL = `${API_BASE_URL}/list-users`;

type Company = {
  company_id: string;
  name: string;
  is_active: boolean;
  // Puede venir null en entidades viejas creadas antes de que este campo existiera.
  created_at: string | null;
  // Confirmado y desplegado 2026-09-21 (Bloque 5) — reemplaza a la
  // impersonación descartada: 2 cuentas reales marcadas así, para
  // pruebas/demos. Desde 2026-12-11 cuentan en list-global-activity y list-platform-kpis (ADR-0077);
  // siguen fuera de la exportación de contactos (shared/contacts_export.py).
  is_demo: boolean;
};
type CompanyUser = {
  user_id: string;
  email: string;
  full_name: string | null;
  role: string;
  company_id: string | null;
  is_owner?: boolean;
  is_active: boolean;
};
type StatusFilter = "all" | "active" | "inactive";

export default function AdminCompanies() {
  const { isAdmin, loading } = useAuth();
  const queryClient = useQueryClient();

  const { data: companies = [], isLoading: companiesLoading, error: companiesError, refetch: refetchCompanies } = useQuery({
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
      assertOk(res); // un fallo no es "sin usuarios": la columna Usuarios y "Sin dueño" no se pintan de una lista vacía
      const data = await res.json();
      return (data.users ?? []) as CompanyUser[];
    },
    enabled: isAdmin,
    retry: retryUnlessClientError,
  });

  useSessionExpiredRedirect(errorStatus(usersError));

  const invalidateCompanies = () => queryClient.invalidateQueries({ queryKey: ["admin-companies"] });

  const [statusFilter, setStatusFilter] = useUrlState<StatusFilter>("status", "all", { allowed: ["all", "active", "inactive"], replace: true, notice: (v) => `No reconocemos el estado "${v}". Mostramos todas.` });
  const visibleCompanies =
    statusFilter === "all" ? companies : companies.filter((c) => c.is_active === (statusFilter === "active"));
  const {
    query: search,
    setQuery: setSearch,
    page,
    setPage,
    totalPages,
    filteredCount,
    pageItems: pagedCompanies,
  } = useTablePage(visibleCompanies, (c, q) => c.name.toLowerCase().includes(q));

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  // Alta con elección de plan (D92.3, D95): Basic por defecto; Premium pide pagador, vigencia y motivo.
  const [newPlan, setNewPlan] = useState<PlanTier>("basic");
  const [planForm, setPlanForm] = useState<SourceFormState>({ ...emptySourceForm(), plan: "premium" });
  const [createSubmitted, setCreateSubmitted] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Company | null>(null);
  const [editName, setEditName] = useState("");
  const [editActive, setEditActive] = useState(true);
  const [editDemo, setEditDemo] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Error de guardado dentro del formulario de edición (no solo un aviso que se va).
  const [editError, setEditError] = useState<string | null>(null);
  // Apagar "Activa" y guardar desactiva la startup: antes de enviarlo se confirma con sus consecuencias (AUD-059).
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  // Reenviar acceso (Fase 6, backend confirmado 2026-09-21) — a TODOS los
  // miembros activos de la empresa, no un usuario puntual (eso vive en
  // AdminUsers.tsx).
  const { resendAccess, sending: resendingAccess } = useResendAccess();
  const [resendTarget, setResendTarget] = useState<Company | null>(null);
  const confirmResendAccess = async () => {
    if (!resendTarget) return;
    const ok = await resendAccess({ company_id: resendTarget.company_id });
    if (ok) setResendTarget(null);
  };

  // Acciones en bloque (Fase 8 del plan de Admin) — desactivar usa el batch
  // real confirmado 2026-09-21 (Bloque 8: PATCH manage-companies con
  // company_ids + is_active, devuelve {results:[{id,success,error?}]} — se
  // revisa fila por fila, nunca se asume éxito total por el 200). Eliminar
  // va una petición por elemento (el batch no cubre delete) y se cuenta cada respuesta.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmBulkDeactivate, setConfirmBulkDeactivate] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  // Las ya inactivas no cambian: no cuentan ni se envían al desactivar en bloque.
  const bulkDeactivateIds = Array.from(selected).filter((id) => companies.find((c) => c.company_id === id)?.is_active);
  const selectedActiveCount = bulkDeactivateIds.length;
  const selectedInactiveCount = Array.from(selected).filter((id) => companies.find((c) => c.company_id === id)?.is_active === false).length;
  const bulkDeactivate = async () => {
    if (bulkDeactivateIds.length === 0) {
      setConfirmBulkDeactivate(false);
      toast.info("Ninguna de las seleccionadas está activa.");
      return;
    }
    setBulkBusy(true);
    try {
      const res = await fetch(MANAGE_COMPANIES_URL, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_ids: bulkDeactivateIds, is_active: false }),
      });
      if (await handleGatewayError(res, { mayBePartial: true })) {
        setConfirmBulkDeactivate(false);
        // Pudo quedar a medias: la lista se vuelve a leer para mostrar el estado real.
        invalidateCompanies();
        return;
      }
      const data = (await res.json()) as { results: { id: string; success: boolean; error?: string }[] };
      const failed = data.results.filter((r) => !r.success);
      const okCount = data.results.length - failed.length;
      if (okCount > 0) toast.success(bulkDeactivatedNotice(okCount));
      if (failed.length > 0) {
        toast.error(bulkDeactivateFailedNotice(failed.map((r) => companies.find((c) => c.company_id === r.id)?.name ?? r.id)), BULK_ERROR_TOAST);
      }
      // Quedan seleccionadas solo las que fallaron, para poder reintentar.
      setSelected(new Set(failed.map((r) => r.id)));
      setConfirmBulkDeactivate(false);
      invalidateCompanies();
    } catch {
      setConfirmBulkDeactivate(false);
      toast.error(GATEWAY_NETWORK_MESSAGE("desactivar las startups", { mayBePartial: true }), BULK_ERROR_TOAST);
      invalidateCompanies();
    } finally {
      setBulkBusy(false);
    }
  };
  const bulkDelete = async () => {
    setBulkBusy(true);
    try {
      const { ok, failed, unconfirmed, sessionExpired } = await runBulkRequests(Array.from(selected), (company_id) =>
        fetch(MANAGE_COMPANIES_URL, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete_company", company_id }),
        }),
      );
      if (ok.length > 0) {
        // El plazo de 30 días es solo de las que estaban activas: las inactivas conservan su fecha original.
        const okActive = ok.filter((id) => companies.find((c) => c.company_id === id)?.is_active).length;
        toast.success(bulkRemovedNotice(okActive, ok.length - okActive));
      }
      if (failed.length > 0) {
        const nameOf = (id: string) => companies.find((c) => c.company_id === id)?.name ?? id;
        const sure = failed.filter((id) => !unconfirmed.includes(id));
        const plural = (n: number) => `startup${n === 1 ? "" : "s"}`;
        // Un solo aviso con ambos grupos: varios apilados dejan leer solo el último.
        // Un 5xx o la falta de respuesta no prueba que no se eliminó: se pide revisar la lista.
        const parts: string[] = [];
        if (sure.length > 0) parts.push(`No pudimos eliminar ${sure.length} ${plural(sure.length)}: ${sure.map(nameOf).join(", ")}. Vuelve a intentarlo.`);
        if (unconfirmed.length > 0) {
          parts.push(`No pudimos confirmar la eliminación de ${unconfirmed.length} ${plural(unconfirmed.length)}: ${unconfirmed.map(nameOf).join(", ")}. Revisa su estado en la lista y vuelve a intentarlo.`);
        }
        toast.error(parts.join(" "), BULK_ERROR_TOAST);
      }
      // Quedan seleccionadas solo las que fallaron, para poder reintentar.
      setSelected(new Set(failed));
      setConfirmBulkDelete(false);
      invalidateCompanies();
      if (sessionExpired) redirectToLogin();
    } finally {
      setBulkBusy(false);
    }
  };

  const planErrors = newPlan === "premium" ? validateSourceForm({ ...planForm, plan: "premium" }, null) : {};
  const resetCreate = () => {
    setNewName("");
    setNewPlan("basic");
    setPlanForm({ ...emptySourceForm(), plan: "premium" });
    setCreateSubmitted(false);
    setCreateError(null);
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      const body: Record<string, unknown> = { name: newName.trim() };
      if (newPlan === "premium") body.plan = buildCompanyPlanField({ ...planForm, plan: "premium" });
      const res = await fetch(MANAGE_COMPANIES_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) return;
      if (res.status === 401) {
        redirectToLogin();
        throw new Error("unauthorized");
      }
      const data = await res.json().catch(() => null);
      // Si el plan no se pudo aplicar el servidor NO crea la empresa: se dice así, sin declarar éxito.
      const detail = typeof data?.error === "string" && /\s/.test(data.error) ? ` ${data.error}` : "";
      setCreateError(
        res.status === 403
          ? "Solo un admin puede crear startups."
          : `No pudimos crear la startup.${detail || " Revisa los datos y prueba de nuevo."}${newPlan === "premium" ? " No se creó ninguna startup." : ""}`,
      );
      throw new Error("create failed");
    },
    onSuccess: () => {
      toast.success(newPlan === "premium" ? "Startup creada con plan Premium" : "Startup creada con plan Basic");
      resetCreate();
      setCreateOpen(false);
      invalidateCompanies();
    },
    onError: () => {
      // El mensaje ya quedó en el diálogo.
    },
  });

  const openEdit = (c: Company) => {
    setEditing(c);
    setEditName(c.name);
    setEditActive(c.is_active);
    setEditDemo(c.is_demo);
    setEditError(null);
  };

  // deactivateOnly: el diálogo de confirmación avisa que los demás cambios del formulario no se guardan, así que solo se envía el id y is_active:false.
  const updateMutation = useMutation({
    mutationFn: async (opts?: { deactivateOnly?: boolean }) => {
      if (!editing) return;
      const deactivateOnly = !!opts?.deactivateOnly;
      const action = deactivateOnly ? "desactivar la startup" : "guardar los cambios de la startup";
      const changesActive = deactivateOnly || editing.is_active !== editActive;
      let res: Response;
      try {
        res = await fetch(MANAGE_COMPANIES_URL, {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            deactivateOnly
              ? { company_id: editing.company_id, is_active: false }
              : { company_id: editing.company_id, name: editName.trim(), is_active: editActive, is_demo: editDemo },
          ),
        });
      } catch {
        throw new Error(GATEWAY_NETWORK_MESSAGE(action, { mayBePartial: changesActive }));
      }
      const failure = await gatewayFailureMessage(res, action, { mayBePartial: changesActive });
      if (failure) throw new Error(failure);
    },
    onError: (e: Error) => {
      setEditError(e.message);
      // Si el cambio pudo quedar a medias, la lista debe mostrar el estado real.
      invalidateCompanies();
    },
    onSuccess: (_data, opts) => {
      toast.success(opts?.deactivateOnly ? orgDeactivatedNotice("company") : "Startup actualizada");
      setEditing(null);
      invalidateCompanies();
    },
  });

  const removeMutation = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const action = "eliminar la startup";
      let res: Response;
      try {
        res = await fetch(MANAGE_COMPANIES_URL, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete_company", company_id: editing.company_id }),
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
      invalidateCompanies();
    },
    onSuccess: () => {
      toast.success(orgRemovedNotice("company", !!editing?.is_active));
      setConfirmDelete(false);
      setEditing(null);
      invalidateCompanies();
    },
  });

  const busy = createMutation.isPending || updateMutation.isPending || removeMutation.isPending;

  const create = () => {
    setCreateError(null);
    setCreateSubmitted(true);
    if (!newName.trim()) return toast.error("Nombre requerido");
    if (Object.keys(planErrors).length > 0) return;
    createMutation.mutate();
  };
  const update = () => {
    setEditError(null);
    if (editing?.is_active && !editActive) {
      setConfirmDeactivate(true);
      return;
    }
    updateMutation.mutate({});
  };
  const remove = () => removeMutation.mutate();
  // Si además de apagar "Activa" se cambió el nombre o la marca demo, esos cambios no se envían al desactivar desde el formulario.
  const hasOtherEdits = !!editing && (editName.trim() !== editing.name || editDemo !== editing.is_demo);

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!isAdmin) return <WrongRoleScreen area="admin" />;

  return (
    <AppLayout>
      <div className="page-container">
        <PageHeader
          title="Startups"
          subtitle="Gestión de startups del ecosistema."
          action={
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus aria-hidden="true" /> Nueva startup
            </Button>
          }
        />

        <DataTableToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Buscar startup por nombre…"
          filters={
            <Select value={statusFilter} onValueChange={(v: StatusFilter) => setStatusFilter(v)}>
              <SelectTrigger className="w-field-md" aria-label="Filtrar por estado"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                <SelectItem value="active">Activas</SelectItem>
                <SelectItem value="inactive">Inactivas</SelectItem>
              </SelectContent>
            </Select>
          }
        />

        {companiesLoading ? (
          <SkeletonSection rows={5} columns={5} />
        ) : companiesError ? (
          <LoadError what="las startups" status={errorStatus(companiesError)} onRetry={() => void refetchCompanies()} forbiddenHint="Solo un admin puede verlas." />
        ) : (
          <>
            {usersError && (
              <div role="alert" className="mb-4 flex flex-wrap items-center gap-2 text-base text-text-secondary">
                No pudimos cargar los usuarios: la columna Usuarios puede estar incompleta.
                <Button size="sm" variant="secondary" onClick={() => void refetchUsers()}>Reintentar</Button>
              </div>
            )}
            <DataTable
              selectable
            centerCells
              selectedKeys={selected}
              onSelectionChange={setSelected}
              columns={[
                {
                  header: "Nombre",
                  cell: (c) => (
                    <Link to={`/admin/startup/${c.company_id}`} className="font-medium inline-flex max-w-field-md items-center gap-2 hover:underline">
                      <span className="truncate" title={c.name}>{c.name}</span>
                      {c.is_demo && (
                        <Badge>Demo</Badge>
                      )}
                    </Link>
                  ),
                },
                {
                  header: "Usuarios",
                  // El aviso "Sin dueño" queda en una sola línea: todas las filas miden lo mismo con o sin él.
                  cellClassName: "whitespace-nowrap",
                  cell: (c) => (
                    <div className="flex items-center gap-3">
                      <MembersCell members={users.filter((u) => u.company_id === c.company_id)} />
                      <OwnerMissingNote org={{ id: c.company_id, kind: "company", is_active: c.is_active }} users={users} />
                    </div>
                  ),
                },
                {
                  header: "Estado",
                  cell: (c) => <StatusBadge isActive={c.is_active} activeLabel="Activa" inactiveLabel="Inactiva" />,
                },
                {
                  header: "Creada",
                  cell: (c) => (
                    <span className="text-xs text-text-secondary">
                      {c.created_at ? new Date(c.created_at).toLocaleDateString("es-AR") : "Sin dato"}
                    </span>
                  ),
                },
                {
                  header: "Acciones",
                  align: "right",
                  cellClassName: "whitespace-nowrap",
                  cell: (c) => (
                    <div className="flex items-center justify-end gap-2">
                      <IconButton
                        size="sm"
                        variant="ghost"
                        onClick={() => setResendTarget(c)}
                        label={`Reenviar acceso a ${c.name}`}
                        title="Reenviar acceso"
                        icon={<Mail aria-hidden="true" />}
                      />
                      <Button size="sm" variant="ghost" onClick={() => openEdit(c)}>
                        <Pencil aria-hidden="true" /> Editar
                      </Button>
                    </div>
                  ),
                },
              ]}
              rows={pagedCompanies}
              rowKey={(c) => c.company_id}
              emptyLabel={
                companies.length > 0 ? (
                  <EmptyState
                    bordered={false}
                    icon={Building2}
                    title="Ninguna startup coincide."
                    description="Prueba con otro nombre o quita los filtros para ver todas."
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
                    icon={Building2}
                    title="No hay startups todavía."
                    description="Aquí verás cada startup con sus usuarios y su estado. Crea la primera para poder invitar a su equipo."
                    action={{ label: "Crear startup", onClick: () => setCreateOpen(true) }}
                  />
                )
              }
            />
            <TablePagination page={page} totalPages={totalPages} totalCount={filteredCount} onPageChange={setPage} />
          </>
        )}

        {selected.size > 0 && (
          <BulkSelectionBar label={`${selected.size} startup${selected.size === 1 ? "" : "s"} seleccionada${selected.size === 1 ? "" : "s"}`}>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                // Sin activas no hay nada que desactivar: se dice, no se abre un diálogo de cero startups.
                if (bulkDeactivateIds.length === 0) toast.info("Ninguna de las seleccionadas está activa.");
                else setConfirmBulkDeactivate(true);
              }}
              disabled={bulkBusy}
            >
              Desactivar
            </Button>
            <Button size="sm" variant="danger" onClick={() => setConfirmBulkDelete(true)} disabled={bulkBusy}>
              Eliminar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())} disabled={bulkBusy}>
              Cancelar
            </Button>
          </BulkSelectionBar>
        )}
      </div>

      <FormDialog
        size="narrow"
        open={createOpen}
        onOpenChange={(o) => {
          setCreateOpen(o);
          if (!o) resetCreate();
        }}
        title="Nueva startup"
        description="Se crea activa y sin usuarios asignados todavía. Elige con qué plan arranca: el plan queda aplicado antes de mandarle el enlace de acceso."
        onSubmit={create}
        submitLabel={createMutation.isPending ? "Creando…" : "Crear"}
        busy={busy}
      >
        <FormField label="Nombre" htmlFor="new-company-name">
          <Input id="new-company-name" value={newName} onChange={(e) => setNewName(e.target.value)} />
        </FormField>
        <FormField label="Plan inicial" htmlFor="new-company-plan" helpText={newPlan === "premium" ? "Premium pide el pagador, la vigencia y el motivo del plan." : "Basic es el plan por defecto y no pide más datos."}>
          <Select value={newPlan} onValueChange={(v: PlanTier) => setNewPlan(v)}>
            <SelectTrigger id="new-company-plan"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="basic">{PLAN_LABELS.basic}</SelectItem>
              <SelectItem value="premium">{PLAN_LABELS.premium}</SelectItem>
            </SelectContent>
          </Select>
        </FormField>
        {newPlan === "premium" && (
          <PlanSourceFields
            form={planForm}
            set={(patch) => setPlanForm((f) => ({ ...f, ...patch }))}
            errors={planErrors}
            showErrors={createSubmitted}
            minDate={todayIso()}
            hidePlanChoice
            idPrefix="new-company"
          />
        )}
        {createError && (
          <p role="alert" className="text-base text-danger">
            {createError}
          </p>
        )}
      </FormDialog>

      <FormDialog
        size="narrow"
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title="Editar startup"
        error={editError}
        description="Cambia el nombre, actívala o desactívala, o márcala como cuenta demo."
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
        <TextField label="Nombre" value={editName} onChange={(e) => setEditName(e.target.value)} />
        <Switch
          label={editing?.is_active ? "Activa" : "Reactivar"}
          checked={editActive}
          onCheckedChange={setEditActive}
          aria-label={editing?.is_active ? "Startup activa" : "Reactivar startup"}
        />
        <Switch label="Cuenta demo" hint="Para pruebas y demos. Cuenta en los KPIs y la actividad. No sale en la exportación de contactos." checked={editDemo} onCheckedChange={setEditDemo} aria-label="Cuenta demo" />
      </FormDialog>

      <ConfirmationDialog
        open={!!resendTarget}
        onOpenChange={(o) => !o && setResendTarget(null)}
        title={`¿Reenviar acceso a todos los miembros de ${resendTarget?.name}?`}
        description="Cada miembro activo de esta startup recibe un nuevo acceso por correo. El anterior deja de servir. El nuevo es de un solo uso y vence en 7 días."
        confirmLabel="Reenviar"
        onConfirm={confirmResendAccess}
        busy={resendingAccess}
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
        {editing && !editing.is_active ? <p>{orgAlreadyInactiveText("company")}</p> : <OrgConsequencesList kind="company" />}
      </ConfirmationDialog>

      <ConfirmationDialog
        open={confirmDeactivate}
        onOpenChange={setConfirmDeactivate}
        title={`¿Desactivar ${editing?.name ?? "esta startup"}?`}
        description="Revisa qué cambia antes de confirmar."
        confirmLabel="Desactivar"
        busyLabel="Desactivando…"
        variant="destructive"
        onConfirm={() => updateMutation.mutate({ deactivateOnly: true }, { onSettled: () => setConfirmDeactivate(false) })}
        busy={updateMutation.isPending}
      >
        <OrgConsequencesList kind="company" extra={hasOtherEdits ? OTHER_CHANGES_NOT_SAVED : undefined} />
      </ConfirmationDialog>

      <ConfirmationDialog
        open={confirmBulkDeactivate}
        onOpenChange={setConfirmBulkDeactivate}
        title={`¿Desactivar ${bulkDeactivateIds.length} startup${bulkDeactivateIds.length === 1 ? "" : "s"}?`}
        description={`${affectedSummary(companies.filter((c) => bulkDeactivateIds.includes(c.company_id)).map((c) => c.name), "desactivar")}${bulkDeactivateIds.length < selected.size ? " Las que ya están inactivas no cambian." : ""} Para cada una:`}
        confirmLabel="Desactivar"
        busyLabel="Desactivando…"
        variant="destructive"
        onConfirm={bulkDeactivate}
        busy={bulkBusy}
      >
        <OrgConsequencesList kind="company" />
      </ConfirmationDialog>

      <ConfirmationDialog
        open={confirmBulkDelete}
        onOpenChange={setConfirmBulkDelete}
        title={`¿Eliminar ${selected.size} startup${selected.size === 1 ? "" : "s"}?`}
        description={
          selectedActiveCount === 0
            ? `${affectedSummary(companies.filter((c) => selected.has(c.company_id)).map((c) => c.name))} ${bulkAllInactiveText(selectedInactiveCount)}`
            : `${affectedSummary(companies.filter((c) => selected.has(c.company_id)).map((c) => c.name))}${selectedInactiveCount > 0 ? ` ${BULK_INACTIVE_KEEP_DATE} Para las que están activas:` : " Para cada una:"}`
        }
        confirmLabel="Eliminar"
        variant="destructive"
        onConfirm={bulkDelete}
        busy={bulkBusy}
      >
        {selectedActiveCount > 0 && <OrgConsequencesList kind="company" />}
      </ConfirmationDialog>
    </AppLayout>
  );
}