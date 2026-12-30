import { track } from "@/lib/analytics";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useFirstUseProgress } from "@/hooks/useFirstUseProgress";
import { useReportsList, useReportShares, reportsKey, reportSharesKey } from "@/hooks/useReportsList";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { NoMembershipScreen, NoMembershipBanner } from "@/components/NoMembershipScreen";
import { LoadingState } from "@/components/LoadingState";
import { EmptyState } from "@/components/EmptyState";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { ActionLink, Badge, Button, Card, CardMessage, CardRow, CardRows, IconButton, SearchField, TextField } from "@/components/ds";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useReadOnly } from "@/hooks/useReadOnly";
import { useMemberPermissions } from "@/hooks/useMemberPermissions";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { handleMembershipError } from "@/lib/membership";
import {
  CREATE_FINANCIAL_REPORT_URL,
  DELETE_FINANCIAL_REPORT_URL,
  type ReportSummary,
} from "@/lib/financialReports";
import { MONTH_LABELS, toPeriodString, parsePeriodString } from "@/lib/metricPeriod";
import { lastCompletePeriod } from "@/lib/variation";
import { PeriodSelect } from "@/components/metrics/PeriodSelect";
import { toast } from "sonner";
import { FileText, Trash2, Search } from "lucide-react";
import InvestorReporting from "@/pages/InvestorReporting";

const ESTADO_FILTROS = [
  { value: "all", label: "Todos" },
  { value: "shared", label: "Compartidos" },
  { value: "drafts", label: "Borradores" },
] as const;
type EstadoFiltro = (typeof ESTADO_FILTROS)[number]["value"];

// Estado que viene del backend: nunca publicado = Borrador; publicado con
// cambios después = Cambios sin publicar; publicado y al día = Publicado vN.
function ReportStatusPill({ report }: { report: ReportSummary }) {
  const version = report.published_version ?? null;
  const pending = version != null && report.has_unpublished_changes === true;
  const label = version == null ? "Borrador" : pending ? "Cambios sin publicar" : `Publicado v${version}`;
  return (
    <Badge variant={version == null ? "neutral" : pending ? "warning" : "success"} className="shrink-0">
      {label}
    </Badge>
  );
}

const MONTHS_LONG_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

// Período con mes completo y mayúscula inicial, como en el mockup: "Abril 2026".
function formatReportPeriodLong(period: string): string {
  const [y, m] = period.split("-").map(Number);
  const name = MONTHS_LONG_ES[m - 1] ?? "";
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${y}`;
}

// Un único cálculo del destino de una fila: el enlace del nombre y el botón lo comparten.
// Dueño sin período: editor para fijarlo. Dueño con borrador o cambios sin publicar: edición.
// Dueño con versión publicada al día, o quien no es dueño: vista previa.
function reportDestination(r: ReportSummary, isOwner: boolean): { to: string; label: "Fijar período" | "Editar" | "Ver" } {
  const base = `/reporting/${r.report_id}`;
  if (!isOwner) return { to: `${base}?mode=preview`, label: "Ver" };
  if (!r.period) return { to: base, label: "Fijar período" };
  if (r.published_version == null || r.has_unpublished_changes === true) return { to: `${base}?mode=edit`, label: "Editar" };
  return { to: `${base}?mode=preview`, label: "Ver" };
}

function longDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} de ${MONTHS_LONG_ES[d.getMonth()]}`;
}

function relativeAgo(iso: string): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (diffMin < 2) return "hace un momento";
  if (diffMin < 60) return `hace ${diffMin} min`;
  const hours = Math.floor(diffMin / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return `hace ${days} ${days === 1 ? "día" : "días"}`;
}

// Línea de datos de la fila, con el texto del mockup aprobado. shareCount null
// = no mostrar nada de compartidos (no es dueño).
function reportMeta(r: ReportSummary, shareCount: number | null): string {
  if (!r.period) return "Sin período definido. Fija un mes para que el reporte muestre los datos de ese mes.";
  const period = formatReportPeriodLong(r.period);
  const shared = shareCount == null ? null : shareCount > 0 ? `${shareCount} ${shareCount === 1 ? "fondo" : "fondos"}` : null;
  const parts: string[] = [period];
  if (r.published_version == null) {
    parts.push(`Borrador guardado ${relativeAgo(r.updated_at)}`);
  } else if (r.has_unpublished_changes) {
    parts.push(`Editado ${relativeAgo(r.updated_at)}`);
    parts.push(`Publicado v${r.published_version}${shared ? `, compartido con ${shared}` : ""}`);
  } else {
    parts.push(r.last_published_at ? `Publicado el ${longDate(r.last_published_at)}` : `Publicado v${r.published_version}`);
    if (shareCount != null) parts.push(shared ? `Compartido con ${shared}` : "Sin compartir");
  }
  return parts.join(" · ");
}

export default function Reporting() {
  const { user, loading, role, company_id, email, is_owner } = useAuth();
  const readOnly = useReadOnly();
  // Solo para decidir qué botón ofrecer en los vacíos; la autoridad es el servidor.
  const { permissions: memberPerms } = useMemberPermissions(company_id ?? null, role === "user" && !is_owner);
  const canLoadValues = !readOnly.readOnly && (!!is_owner || memberPerms?.edit_values === true);
  const canCreate = !readOnly.readOnly && !!is_owner;
  const navigate = useNavigate();
  const [dismissed, setDismissed] = useState(false);
  const [reopen, setReopen] = useState(false);

  // Listas con TanStack Query y clave invalidable: tras una escritura del Asistente se vuelven a pedir solas.
  const reportsQuery = useReportsList(company_id ?? null);
  // Un reporte agrupa métricas ya cargadas: sin ningún valor, el vacío manda primero a cargarlas.
  const firstUse = useFirstUseProgress(company_id ?? null, !!is_owner, true);
  const sharesQuery = useReportShares(company_id ?? null, !!is_owner);
  const reports = reportsQuery.reports;
  const shares = sharesQuery.shares;
  const loadingReports = reportsQuery.loading;
  // Un fallo del servidor no es una lista vacía: se muestra con "Reintentar" (status null = red).
  const reportsError = reportsQuery.isError ? { status: reportsQuery.errorStatus } : null;
  const sharesError = sharesQuery.isError;
  // Mientras cargan (o si fallan) los shares no se sabe con quién se compartió: no se dice "Sin compartir".
  const sharesUnknown = sharesError || sharesQuery.loading;
  const loadReports = reportsQuery.reload;
  const loadShares = sharesQuery.reload;
  useUnauthorizedRedirect(reportsError?.status);
  const queryClient = useQueryClient();

  const shareCountByReport = shares.reduce<Record<string, number>>((acc, s) => {
    acc[s.report_id] = (acc[s.report_id] ?? 0) + 1;
    return acc;
  }, {});

  // Búsqueda y filtro viven en la URL (?q= y ?status=) para que el enlace
  // reproduzca la vista. Reemplazan la entrada del historial al tipear.
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get("q") ?? "";
  const rawEstado = searchParams.get("status");
  const estado: EstadoFiltro = ESTADO_FILTROS.some((o) => o.value === rawEstado)
    ? (rawEstado as EstadoFiltro)
    : "all";
  useEffect(() => {
    if (rawEstado && !ESTADO_FILTROS.some((o) => o.value === rawEstado)) toast.info(`No reconocemos el filtro "${rawEstado}". Mostramos todos los reportes.`);
  }, [rawEstado]);
  const filtering = query.trim() !== "" || estado !== "all";

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setSearchParams(next, { replace: true });
  };
  const clearFilters = () => updateParams({ q: null, status: null });

  const visibleReports = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reports.filter((r) => {
      if (q && !r.name.toLowerCase().includes(q)) return false;
      if (is_owner && estado !== "all") {
        const shared = (shareCountByReport[r.report_id] ?? 0) > 0;
        if (estado === "shared" && !shared) return false;
        // "Borradores" = nunca publicados (el filtro ya no depende de compartir).
        if (estado === "drafts" && r.published_version != null) return false;
      }
      return true;
    });
  }, [reports, query, estado, is_owner, shareCountByReport]);

  const [createOpen, setCreateOpen] = useState(false);

  // Deep link ?new=1: abre el diálogo de creación. Se limpia el parámetro
  // para que una recarga no lo vuelva a abrir.
  // Espera a que is_owner esté resuelto: antes de eso no se sabe si puede crear.
  useEffect(() => {
    if (searchParams.get("new") !== "1" || !is_owner) return;
    setCreateOpen(true);
    updateParams({ new: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, is_owner]);
  const [newName, setNewName] = useState("");
  // Mientras no edites el campo, el nombre sugerido sigue al período elegido.
  const [nameTouched, setNameTouched] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [newPeriod, setNewPeriod] = useState(() => {
    // El mes por defecto de un reporte nuevo es el último mes cerrado; el mes en curso sigue disponible en el selector.
    const { y, m } = parsePeriodString(lastCompletePeriod());
    return { month: m, year: y };
  });
  const [creating, setCreating] = useState(false);
  const suggestedName = `Reporte de ${formatReportPeriodLong(toPeriodString(newPeriod.month, newPeriod.year))}`;
  const nameValue = nameTouched ? newName : suggestedName;
  const existingWithName = nameValue.trim()
    ? reports.find((r) => r.name.trim().toLowerCase() === nameValue.trim().toLowerCase())
    : undefined;
  const handleCreateOpenChange = (open: boolean) => {
    setCreateOpen(open);
    if (!open) {
      setNameTouched(false);
      setNewName("");
      setNameError(null);
    }
  };

  const creatingRef = useRef(false); // guarda síncrona contra doble envío: `creating` llega tarde
  const createReport = async () => {
    if (!company_id || creatingRef.current) return;
    if (!nameValue.trim()) {
      setNameError("Ponle un nombre al reporte.");
      nameRef.current?.focus();
      return;
    }
    creatingRef.current = true;
    setCreating(true);
    try {
      const res = await fetch(CREATE_FINANCIAL_REPORT_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_id,
          name: nameValue.trim(),
          period: toPeriodString(newPeriod.month, newPeriod.year),
        }),
      });
      if (await handleMembershipError(res)) return;
      const data = await res.json();
      track("report_created");
      toast.success("Reporte creado");
      handleCreateOpenChange(false);
      navigate(`/reporting/${data.report_id}`);
    } catch {
      toast.error("No se pudo crear el reporte");
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  const [deleteTarget, setDeleteTarget] = useState<ReportSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const deletingRef = useRef(false);
  const deleteReport = async () => {
    if (!deleteTarget || deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      const res = await fetch(DELETE_FINANCIAL_REPORT_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report_id: deleteTarget.report_id }),
      });
      if (await handleMembershipError(res)) return;
      toast.success("Reporte eliminado");
      await queryClient.invalidateQueries({ queryKey: reportsKey(company_id ?? null) });
      await queryClient.invalidateQueries({ queryKey: reportSharesKey(company_id ?? null) });
      setDeleteTarget(null);
    } catch {
      toast.error("No se pudo eliminar el reporte");
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  // Rediseño Investor (2026-08-23): misma ruta /reporting, role-branched —
  // mismo criterio que Connections.tsx. Va después de todos los hooks de
  // arriba (rules-of-hooks) — cero cambios al resto de este archivo, que
  // sigue siendo 100% la experiencia del founder.
  if (role === "investor") return <InvestorReporting />;
  if (role !== "user") return <WrongRoleScreen area="startup" />;

  if (!company_id) {
    if (!dismissed || reopen) {
      return (
        <AppLayout>
          <NoMembershipScreen
            role="user"
            email={email}
            onDismiss={() => {
              setDismissed(true);
              setReopen(false);
            }}
          />
        </AppLayout>
      );
    }
    return (
      <AppLayout>
        <div className="page-container">
          <NoMembershipBanner role="user" onOpen={() => setReopen(true)} />
          <Card className="text-center text-text-secondary">
            Aquí verás los reportes de tu startup, que sirven para mostrarle tus métricas a un fondo. Para unirte a una startup, usa Configurar ahora, arriba.
          </Card>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="page-container">
        <PageHeader
          size="compact"
          title="Reporting"
          subtitle="Arma un reporte con las métricas que quieras y compártelo con un fondo puntual."
          action={
            // Sin reportes el vacío de abajo ya ofrece el botón: la cabecera no lo repite.
            is_owner && !reportsError && reports.length > 0 && (
              <Button variant="primary" onClick={() => setCreateOpen(true)} {...readOnly.writeProps}>
                Nuevo reporte
              </Button>
            )
          }
        />

        {!loadingReports && !reportsError && reports.length > 0 && (
          <>
            <div className="mb-4 flex flex-wrap items-end gap-3">
              <SearchField
                label="Buscar reporte"
                placeholder="Nombre del reporte"
                value={query}
                onChange={(e) => updateParams({ q: e.target.value || null })}
                className="w-full sm:w-auto sm:flex-1"
              />
              {is_owner && (
                <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
                  {ESTADO_FILTROS.map((opt) => (
                    <Button
                      key={opt.value}
                      variant={estado === opt.value ? "secondary" : "ghost"}
                      aria-pressed={estado === opt.value}
                      onClick={() => updateParams({ status: opt.value === "all" ? null : opt.value })}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              )}
            </div>
            {filtering && (
              <p aria-live="polite" className="mb-3 text-xs text-text-secondary">
                Mostrando {visibleReports.length} de {reports.length} reportes
              </p>
            )}
          </>
        )}

        {sharesError && !reportsError && (
          <div className="mb-3 text-base">
            <CardMessage tone="error" onRetry={loadShares}>
              No pudimos cargar con quién has compartido cada reporte.
            </CardMessage>
          </div>
        )}

        {loadingReports ? (
          <LoadingState />
        ) : reportsError ? (
          reportsError.status === 401 ? null : (
            <LoadError what="los reportes" status={reportsError.status} onRetry={loadReports} />
          )
        ) : reports.length === 0 ? (
          firstUse.loading ? (
            <LoadingState />
          ) : !firstUse.hasValue && !firstUse.isError ? (
            <EmptyState
              icon={FileText}
              title="Todavía no hay métricas para un reporte."
              description={`Aquí verás los reportes que muestran tus métricas a un fondo. Hace falta al menos un mes con datos. ${
                canLoadValues
                  ? ""
                  : (readOnly.explanation ?? "El dueño de tu startup, o un miembro con permiso para editar valores, carga las métricas.")
              }`.trim()}
              action={canLoadValues ? { label: "Cargar métricas", onClick: () => navigate("/metrics?tab=explorer") } : undefined}
            />
          ) : (
            <EmptyState
              icon={FileText}
              title="Todavía no hay reportes."
              description={`Aquí verás cada reporte con su período y estado. Sirven para mostrarle a un fondo las métricas que elijas. ${
                canCreate ? "" : (readOnly.explanation ?? "Los crea el dueño de tu startup y aparecerán aquí.")
              }`.trim()}
              action={canCreate ? { label: "Crear reporte", onClick: () => setCreateOpen(true) } : undefined}
            />
          )
        ) : visibleReports.length === 0 ? (
          // Sin borde propio la acción sale secundaria: la única primary es "Nuevo reporte" de la cabecera.
          <Card>
            <EmptyState
              bordered={false}
              icon={Search}
              title="Ningún reporte coincide con la búsqueda."
              description="Aquí verás los reportes que coincidan con el nombre y el estado elegidos. Quita los filtros para volver a ver todos."
              action={{ label: "Limpiar búsqueda y filtros", onClick: clearFilters }}
            />
          </Card>
        ) : (
          <Card>
            <CardRows>
              {visibleReports.map((r) => (
                <CardRow key={r.report_id}>
                  <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <Link
                      to={reportDestination(r, !!is_owner).to}
                      className="block min-w-0 flex-1 rounded-btn focus-visible:outline-none focus-visible:shadow-focus"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="min-w-0 break-words text-md font-medium text-text">{r.name}</span>
                        {is_owner && <ReportStatusPill report={r} />}
                      </div>
                      <div className="mt-1 text-xs text-text-secondary">
                        {reportMeta(r, is_owner && !sharesUnknown ? (shareCountByReport[r.report_id] ?? 0) : null)}
                      </div>
                    </Link>
                    <div className="flex flex-wrap items-center gap-3 sm:shrink-0">
                      <Button asChild size="sm">
                        <Link to={reportDestination(r, !!is_owner).to}>{reportDestination(r, !!is_owner).label}</Link>
                      </Button>
                      {is_owner && (
                        <IconButton
                          size="sm"
                          variant="danger"
                          icon={<Trash2 aria-hidden="true" />}
                          label={`Eliminar reporte ${r.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget(r);
                          }}
                        />
                      )}
                    </div>
                  </div>
                </CardRow>
              ))}
            </CardRows>
          </Card>
        )}
      </div>

      <FormDialog
        size="narrow"
        busy={creating}
        open={createOpen}
        onOpenChange={handleCreateOpenChange}
        title="Nuevo reporte"
        onSubmit={createReport}
        footer={
          <>
            <Button variant="ghost" onClick={() => handleCreateOpenChange(false)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={createReport} disabled={creating}>
              {creating ? "Creando…" : "Crear reporte"}
            </Button>
          </>
        }
      >
        <TextField
          id="new-report-name"
          label="Nombre"
          ref={nameRef}
          value={nameValue}
          error={nameError ?? undefined}
          onChange={(e) => {
            setNewName(e.target.value);
            setNameTouched(true);
            setNameError(null);
          }}
          placeholder="Por ejemplo, Reporte mensual"
        />
        {existingWithName && !nameError && (
          <div role="status" className="flex flex-col items-start gap-1 text-xs text-text-secondary">
            <p>Ya tienes un reporte con ese nombre. Puedes seguir, pero cuesta distinguirlos.</p>
            <ActionLink asChild>
              <Link to={reportDestination(existingWithName, !!is_owner).to}>Abrir el reporte existente</Link>
            </ActionLink>
          </div>
        )}
        <FormField label="Período" helpText="El reporte muestra los datos de este mes.">
          <PeriodSelect period={newPeriod} onChange={setNewPeriod} className="w-full" />
        </FormField>
      </FormDialog>

      <ConfirmationDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Eliminar reporte"
        description={
          <>
            ¿Eliminar <span className="text-text font-medium">{deleteTarget?.name}</span>
            {deleteTarget && (
              <>
                {" "}({deleteTarget.period ? formatReportPeriodLong(deleteTarget.period) : "sin período"},{" "}
                {deleteTarget.published_version != null ? `publicado v${deleteTarget.published_version}` : "borrador"})
              </>
            )}
            ? Se deja de compartir con todas las conexiones que lo tuvieran. Esta acción no se puede deshacer.
          </>
        }
        confirmLabel="Eliminar reporte"
        variant="destructive"
        busy={deleting}
        onConfirm={deleteReport}
      />
    </AppLayout>
  );
}
