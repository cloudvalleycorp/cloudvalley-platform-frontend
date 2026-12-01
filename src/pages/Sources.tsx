import { openExternalUrl } from "@/lib/safeUrl";
import { PremiumLockedNotice } from "@/components/PremiumLockedNotice";
import { WrongRoleScreen } from "@/components/WrongRoleScreen";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { FileSpreadsheet, ChevronDown } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { BackLink } from "@/components/BackLink";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { SkeletonSection } from "@/components/SkeletonSection";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { Button } from "@/components/ds";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { useFinancialMetrics } from "@/hooks/useFinancialMetrics";
import { useSources } from "@/hooks/useSources";
import { periodRange } from "@/lib/metricPeriod";
import { FILE_INCONSISTENT_MESSAGE } from "@/lib/uploadValidation";
import { GET_WORKBOOK_DOWNLOAD_URL, type GoogleAccount, type SheetConnection } from "@/lib/sheetsIntegration";
import { allLoads, excelLoads, importRow, isLegacyConnection, manualRows, regionConnectionsFor, targetState, type ExcelLoad, type HistoryFilter, type TargetState } from "@/lib/sources";
import type { SyncTarget } from "@/lib/workbookSync";
import { WorkbookConnectFlow } from "@/components/ingest/WorkbookConnectFlow";
import { UndoImportDialog } from "@/components/ingest/UndoImportDialog";
import { EntityAliasesDialog } from "@/components/metrics/EntityAliasesDialog";
import { EntityResolutionDialog } from "@/components/metrics/EntityResolutionDialog";
import { DuplicateTransactionsDialog } from "@/components/metrics/DuplicateTransactionsDialog";
import { GoogleTargetCard } from "@/components/sources/GoogleTargetCard";
import { ExcelCard, LegacyConnectionCard, ListingMenu } from "@/components/sources/OtherCards";
import { GooglePickerDialog, type PickedSheet } from "@/components/sources/GooglePickerDialog";
import { ReviewSheet } from "@/components/sources/ReviewSheet";
import { ScheduleDialog } from "@/components/sources/ScheduleDialog";
import { SourcesHistory } from "@/components/sources/SourcesHistory";
import { KindLine, StatusPill } from "@/components/sources/SourceBits";
import { LoadingState } from "@/components/LoadingState";

const FILTERS: HistoryFilter[] = ["all", "manual", "upload", "resync"];
const REOPEN_PICKER = "sources:reopen-picker";
const ATTENTION: TargetState[] = ["needs_review", "reconnect", "reanalyze", "error", "stale", "paused"];
// Una pausa que hizo el dueño no pide atención; una que hizo el sistema (con su motivo) sí.
const needsAttention = (t: SyncTarget, state: TargetState) => ATTENTION.includes(state) && !(state === "paused" && !t.last_sync_error);

export default function Sources() {
  const { user, loading, role, company_id, is_owner } = useAuth();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const range = useMemo(() => {
    const now = new Date();
    return periodRange({ month: now.getMonth() + 1, year: now.getFullYear() }, 1);
  }, []);
  const financial = useFinancialMetrics(company_id, range);
  const s = useSources(company_id, is_owner);

  const [flow, setFlow] = useState<{ google: PickedSheet | null } | null>(null);
  const [picker, setPicker] = useState<{ query?: string } | null>(null);
  const [aliasesOpen, setAliasesOpen] = useState(false);
  const [resolveConn, setResolveConn] = useState<SheetConnection | null>(null);
  const [dupConn, setDupConn] = useState<SheetConnection | null>(null);
  const [disconnecting, setDisconnecting] = useState<GoogleAccount | null>(null);
  const [reviewNote, setReviewNote] = useState<string | null>(null);
  const [removingExcel, setRemovingExcel] = useState<ExcelLoad | null>(null);
  // La tarjeta a la que lleva un enlace se resalta unos segundos.
  const [flashId, setFlashId] = useState<string | null>(null);

  // El estado de la pantalla que vale en la URL: tareas (revisar, programar, deshacer) y filtros.
  const reviewId = params.get("revisar");
  const scheduleId = params.get("programar");
  const undoId = params.get("deshacer");
  const filterParam = params.get("tipo") as HistoryFilter | null;
  const filter: HistoryFilter = filterParam && FILTERS.includes(filterParam) ? filterParam : "all";
  const workbook = params.get("planilla");
  const focusConnection = params.get("connection_id");

  const setParam = (key: string, value: string | null, replace = false) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace }
    );

  // Vuelta de Google (?connected=1 / ?error=1): se avisa una vez y se limpia.
  useEffect(() => {
    const connected = params.get("connected");
    const error = params.get("error");
    if (connected) {
      toast.success("Cuenta de Google conectada.");
      // Si la persona venía de elegir una planilla, se vuelve al selector en vez de dejarla a mitad de camino.
      try {
        if (sessionStorage.getItem(REOPEN_PICKER) === "1") setPicker({});
        sessionStorage.removeItem(REOPEN_PICKER);
      } catch {
        // sin sessionStorage la persona vuelve a tocar "Agregar planilla"
      }
    }
    if (error) toast.error("No pudimos conectar con Google. Prueba de nuevo.");
    if (connected || error) {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("connected");
          next.delete("error");
          next.delete("account_id");
          return next;
        },
        { replace: true }
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nameOf = useMemo(() => {
    const byId = new Map(financial.metrics.map((m) => [m.id, m.name]));
    return (id: string) => byId.get(id) ?? id;
  }, [financial.metrics]);

  const reconnectIds = useMemo(() => new Set(s.accounts.filter((a) => a.reconnect_required).map((a) => a.account_id)), [s.accounts]);
  const legacy = useMemo(() => s.connections.filter(isLegacyConnection), [s.connections]);
  const regionConns = s.connections.filter((c) => c.region_import);

  // Sin ninguna cuenta de Google conectada, ninguna planilla de Google se puede leer.
  const noUsableAccount = !s.loading && s.accounts.length === 0;
  const targets = useMemo(() => {
    return s.targets
      .map((t) => {
        const o = s.outcomes[t.target_id];
        const lost = o?.kind === "error" && o.code === "reconnect_required";
        const state: TargetState = lost ? "reconnect" : targetState(t, reconnectIds, null, { noUsableAccount });
        return { t, state };
      })
      .sort((a, b) => Number(needsAttention(b.t, b.state)) - Number(needsAttention(a.t, a.state)));
  }, [s.targets, s.outcomes, reconnectIds, noUsableAccount]);
  const attentionCount = targets.filter((x) => needsAttention(x.t, x.state)).length;

  const excel = useMemo(() => excelLoads(s.imports), [s.imports]);
  const loadsForMember = useMemo(() => allLoads(s.imports), [s.imports]);

  const importRows = useMemo(() => s.imports.map((i) => importRow(i, is_owner)), [s.imports, is_owner]);
  const manual = useMemo(() => manualRows(s.manualLogs), [s.manualLogs]);
  const workbookNames = useMemo(() => Array.from(new Set(s.imports.map((i) => i.file_name).filter((n): n is string => !!n))).sort(), [s.imports]);

  // Un enlace con ?connection_id= (desde Métricas) lleva a esa conexión: se desplaza y se resalta unos segundos.
  const focusedRef = useRef(false);
  useEffect(() => {
    if (focusedRef.current || !focusConnection || s.loading) return;
    focusedRef.current = true;
    setParam("connection_id", null, true);
    if (!is_owner) {
      toast.error("Solo el dueño de la startup puede ver las conexiones de las planillas.");
      return;
    }
    const conn = s.connections.find((c) => c.connection_id === focusConnection);
    if (!conn) {
      toast.error("No encontramos esa conexión. Puede que se haya eliminado.");
      return;
    }
    // Una conexión anterior tiene su tarjeta; un listado de una planilla nueva se muestra en la tarjeta de su planilla.
    const target = conn.region_import ? s.targets.find((t) => t.spreadsheet_id === conn.spreadsheet_id) : null;
    const elementId = !conn.region_import ? `conn-${conn.connection_id}` : target ? `target-${target.target_id}` : `excel-${conn.spreadsheet_name}`;
    setFlashId(elementId);
    window.setTimeout(() => setFlashId((cur) => (cur === elementId ? null : cur)), 4000);
    requestAnimationFrame(() => document.getElementById(elementId)?.scrollIntoView({ behavior: "smooth", block: "center" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusConnection, s.loading, s.connections, s.targets]);

  // Un enlace a una tarea (revisar, programar, deshacer) que no corresponde se explica y se limpia, nunca queda mudo.
  const checkedLinks = useRef(false);
  useEffect(() => {
    if (checkedLinks.current || s.loading) return;
    checkedLinks.current = true;
    if (reviewId) {
      const t = s.targets.find((x) => x.target_id === reviewId);
      if (!t) {
        setParam("revisar", null, true);
        toast.error("No encontramos esa planilla. Puede que se haya eliminado.");
      } else if (t.status !== "needs_review") {
        setParam("revisar", null, true);
        toast.message("Esa planilla no tiene cambios para revisar.");
      }
    }
    if (scheduleId && !s.targets.some((x) => x.target_id === scheduleId)) {
      setParam("programar", null, true);
      toast.error("No encontramos esa planilla. Puede que se haya eliminado.");
    }
    if (undoId && !is_owner) {
      setParam("deshacer", null, true);
      toast.error("Solo el dueño de la startup puede deshacer cargas.");
    }
    if (filterParam && !FILTERS.includes(filterParam)) {
      setParam("tipo", null, true);
      toast.message("No reconocimos ese filtro. Mostramos todo el historial.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.loading]);

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  if (role !== "user") return <WrongRoleScreen area="startup" />;
  if (!company_id) return <Navigate to="/dashboard" replace />;

  const reviewTarget = s.targets.find((t) => t.target_id === reviewId) ?? null;
  const scheduleTarget = s.targets.find((t) => t.target_id === scheduleId) ?? null;

  const addExcel = () => setFlow({ google: null });
  // Pasar de programar a revisar es una sola actualización de la URL: dos seguidas se pisan.
  const goReview = (id: string) => {
    setReviewNote(null);
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("programar");
      next.set("revisar", id);
      return next;
    });
  };
  // Al ir a Google se recuerda de dónde venía la persona para volver al selector.
  const startGoogle = (fromPicker: boolean) => {
    try {
      if (fromPicker) sessionStorage.setItem(REOPEN_PICKER, "1");
    } catch {
      // se sigue sin recordar
    }
    void s.connectGoogle();
  };
  const openOriginal = async (c: SheetConnection) => {
    try {
      const res = await fetch(`${GET_WORKBOOK_DOWNLOAD_URL}?company_id=${encodeURIComponent(company_id)}&connection_id=${encodeURIComponent(c.connection_id)}`, { credentials: "include" });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { code?: unknown } | null;
        if (res.status === 409 && err?.code === "file_inconsistent") {
          toast.error(FILE_INCONSISTENT_MESSAGE);
          return;
        }
        throw new Error("download");
      }
      const data = await res.json();
      if (!openExternalUrl(data?.download_url)) throw new Error("download");
    } catch {
      toast.error("No pudimos abrir el archivo original. Prueba de nuevo.");
    }
  };
  const addGoogle = () => setPicker({});

  // Volver a analizar una planilla de Google ya cargada: con una sola cuenta se va directo, con varias se elige.
  const reanalyze = (t: SyncTarget) => {
    setParam("revisar", null);
    const usable = s.accounts.filter((a) => !a.reconnect_required);
    const own = t.account_id ? usable.find((a) => a.account_id === t.account_id) : null;
    if (own && t.spreadsheet_id) {
      setFlow({ google: { accountId: own.account_id, spreadsheetId: t.spreadsheet_id, name: t.file_name ?? "Planilla de Google" } });
    } else if (usable.length === 1 && t.spreadsheet_id) {
      setFlow({ google: { accountId: usable[0].account_id, spreadsheetId: t.spreadsheet_id, name: t.file_name ?? "Planilla de Google" } });
    } else {
      setPicker({ query: t.file_name ?? undefined });
    }
  };

  const setEnabled = async (t: SyncTarget, enabled: boolean) => {
    const res = await s.saveSettings({ target_id: t.target_id, sync_frequency: t.sync_frequency, ...(t.sync_hour_utc != null ? { sync_hour_utc: t.sync_hour_utc } : {}), enabled });
    if (res.ok) toast.success(enabled ? "Actualización reanudada." : "Actualización pausada.");
    else toast.error(res.message ?? "No pudimos guardar el cambio. Prueba de nuevo.");
  };

  const recheck = async (t: SyncTarget) => {
    setReviewNote(null);
    const outcome = await s.resync(t);
    if (!outcome) return;
    if (outcome.kind === "error") {
      setReviewNote(outcome.message);
      return;
    }
    if (outcome.result.status === "needs_review") {
      setReviewNote("Todavía hay cambios para revisar. Corrígelos en Google y prueba de nuevo, o vuelve a analizar la planilla.");
      return;
    }
    setParam("revisar", null);
    toast.success("Revisión resuelta. La planilla está al día.");
  };

  const resync = async (t: SyncTarget) => {
    const outcome = await s.resync(t);
    if (outcome?.kind === "result") {
      const r = outcome.result;
      if (r.status === "updated") {
        const c = r.summary?.created ?? 0;
        const u = r.summary?.updated ?? 0;
        toast.success(
          c + u === 0
            ? "Planilla actualizada: se actualizaron los listados."
            : `Planilla actualizada: ${c} ${c === 1 ? "valor nuevo" : "valores nuevos"}${u ? `, ${u} ${u === 1 ? "corregido" : "corregidos"}` : ""}.`
        );
      }
    }
  };

  // ---- Cargando una planilla: el flujo ocupa el lugar de la lista.
  if (flow) {
    return (
      <AppLayout>
        <div className="page-container">
          <BackLink to="/metrics" label="Volver a Métricas" className="mb-6" />
          <PageHeader size="compact" title="Fuentes" subtitle="Tus planillas, lo último que se cargó de cada una y cómo mantenerlas al día." />
          <WorkbookConnectFlow
            key={flow.google?.spreadsheetId ?? "file"}
            companyId={company_id}
            metrics={financial.metrics}
            google={flow.google}
            onMetricsChanged={() => financial.reload()}
            onDone={() => {
              setFlow(null);
              void s.refresh();
            }}
            onCancel={() => setFlow(null)}
          />
        </div>
      </AppLayout>
    );
  }

  const listingMenu = (conns: SheetConnection[]) => <ListingMenu connections={conns} onResolve={setResolveConn} onDuplicates={setDupConn} />;
  const nothing = targets.length === 0 && excel.length === 0 && legacy.length === 0;
  // Vacío solo cuando la carga terminó bien: un fallo se avisa aparte y no se presenta como "no hay nada".
  const ownerEmpty = !!is_owner && !s.loading && nothing && !s.ownerDataFailed && !s.importsFailed;
  const memberEmpty = !is_owner && !s.loading && loadsForMember.length === 0 && !s.importsFailed;

  return (
    <AppLayout>
      <div className="page-container space-y-8">
        <div>
          <BackLink to="/metrics" label="Volver a Métricas" className="mb-6" />
          <PageHeader
            size="compact"
            title="Fuentes"
            subtitle="Tus planillas, lo último que se cargó de cada una y cómo mantenerlas al día."
            className="mb-0"
            action={
              is_owner && s.sourceEnabled && !ownerEmpty ? (
                <>
                  {(regionConns.length > 0 || legacy.length > 0) && (
                    <Button type="button" variant="secondary" onClick={() => setAliasesOpen(true)}>Clientes y proveedores</Button>
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="primary" type="button">
                        Agregar planilla
                        <ChevronDown size={14} aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-surface-sm">
                      <DropdownMenuItem onSelect={addGoogle} className="min-h-btn-lg flex-col items-start gap-1">
                        <span className="font-medium">Desde Google Sheets</span>
                        <span className="text-xs text-text-secondary">Eliges la planilla y la mantenemos al día cuando quieras.</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={addExcel} className="min-h-btn-lg flex-col items-start gap-1">
                        <span className="font-medium">Subir Excel o CSV</span>
                        <span className="text-xs text-text-secondary">Subes cada versión nueva cuando la tengas.</span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              ) : undefined
            }
          />
          {!is_owner && !memberEmpty && (
            <p className="mt-4 text-base text-text-secondary">
              Solo el dueño de la startup puede agregar y actualizar planillas. Aquí puedes ver lo que se cargó y cuándo.
            </p>
          )}
        </div>

        {s.loading ? (
          <SkeletonSection rows={4} columns={3} />
        ) : (
          <>
            {is_owner && s.ownerDataFailed && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-danger-border bg-danger-subtle p-4 text-base text-danger">
                <p>No pudimos cargar tus planillas. Revisa tu conexión y prueba de nuevo.</p>
                <Button type="button" variant="secondary" onClick={() => void s.refresh()}>Probar de nuevo</Button>
              </div>
            )}
            {is_owner && !s.sourceEnabled && (
              <div className="space-y-3">
                <PremiumLockedNotice />
                {ownerEmpty && (
                  <Button variant="primary" onClick={() => navigate("/metrics?tab=explorer")}>
                    Cargar mis números
                  </Button>
                )}
              </div>
            )}
            {s.degradedWarning && <p role="status" className="rounded-card border border-warning-border bg-warning-subtle p-4 text-base">{s.degradedWarning}</p>}

            {is_owner && attentionCount > 0 && (
              <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-btn border border-warning-border bg-warning-subtle px-4 py-3">
                <p className="text-base font-medium">{attentionCount === 1 ? "1 planilla necesita tu atención." : `${attentionCount} planillas necesitan tu atención.`}</p>
                <Button
                  type="button"
                  variant="secondary"
                  aria-label={attentionCount === 1 ? "Ver la planilla que necesita atención" : "Ver la primera planilla que necesita atención"}
                  onClick={() => {
                    const first = targets.find((x) => needsAttention(x.t, x.state));
                    const el = first ? document.getElementById(`target-${first.t.target_id}`) : null;
                    el?.scrollIntoView({ behavior: "smooth", block: "center" });
                    el?.querySelector<HTMLElement>("button, a")?.focus();
                  }}
                >
                  Ver
                </Button>
              </div>
            )}

            {ownerEmpty && s.sourceEnabled ? (
              <EmptyState
                icon={FileSpreadsheet}
                title="Aquí verás tus planillas"
                description="Con ellas armamos tus métricas a partir de tus datos. Todavía no has agregado ninguna."
                action={{ label: "Subir Excel o CSV", onClick: addExcel }}
                secondaryAction={{ label: "Conectar Google Sheets", onClick: addGoogle }}
              />
            ) : memberEmpty ? (
              <EmptyState
                icon={FileSpreadsheet}
                title="Aquí verás las planillas cargadas"
                description="Muestran de dónde salen los números de tu startup. Solo el dueño de la startup puede agregarlas."
              />
            ) : null}

            {is_owner && (targets.length > 0 || excel.length > 0) && (
              <section aria-labelledby="sheets-title" className="space-y-4">
                <h2 id="sheets-title" className="text-base font-medium text-text-secondary">Planillas</h2>
                {targets.map(({ t, state }) => (
                  <GoogleTargetCard
                    key={t.target_id}
                    target={t}
                    state={state}
                    canAct={is_owner}
                    busy={!!s.busyTargets[t.target_id]}
                    outcome={s.outcomes[t.target_id]}
                    highlighted={flashId === `target-${t.target_id}`}
                    nameOf={nameOf}
                    extraActions={listingMenu(regionConnectionsFor(s.connections, { spreadsheetId: t.spreadsheet_id, fileName: t.file_name }))}
                    onResync={() => void resync(t)}
                    onSchedule={() => setParam("programar", t.target_id)}
                    onPause={() => void setEnabled(t, false)}
                    onResume={() => void setEnabled(t, true)}
                    onReview={() => goReview(t.target_id)}
                    onReconnect={() => startGoogle(false)}
                    onReanalyze={() => reanalyze(t)}
                    onHistory={() => { setParam("planilla", t.file_name, true); document.getElementById("hist-title")?.scrollIntoView({ behavior: "smooth" }); }}
                    onDismissOutcome={() => s.clearOutcome(t.target_id)}
                  />
                ))}
                {excel.map((l) => (
                  <ExcelCard
                    key={l.key}
                    load={l}
                    canAct={is_owner}
                    highlighted={flashId === `excel-${l.key}`}
                    onRemove={regionConnectionsFor(s.connections, { fileName: l.fileName }).length > 0 ? () => setRemovingExcel(l) : undefined}
                    extraActions={<ListingMenu connections={regionConnectionsFor(s.connections, { fileName: l.fileName })} onResolve={setResolveConn} onDuplicates={setDupConn} onOriginal={(c) => void openOriginal(c)} />}
                    onUpload={addExcel}
                    onHistory={() => { setParam("planilla", l.fileName, true); document.getElementById("hist-title")?.scrollIntoView({ behavior: "smooth" }); }}
                  />
                ))}
              </section>
            )}

            {!is_owner && loadsForMember.length > 0 && (
              <section aria-labelledby="loads-title" className="space-y-3">
                <h2 id="loads-title" className="text-base font-medium text-text-secondary">Planillas cargadas</h2>
                <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-card">
                  {loadsForMember.map((l) => (
                    <li key={l.key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
                      <div className="min-w-0 space-y-1">
                        <p className="break-words text-base font-medium">{l.fileName}</p>
                        <p className="text-xs text-text-secondary">Última carga: {new Date(l.lastImport.finished_at ?? Date.now()).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" })}</p>
                      </div>
                      <KindLine>Cargada una vez</KindLine>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {is_owner && legacy.length > 0 && (
              <section aria-labelledby="legacy-title" className="space-y-4">
                <div className="space-y-1">
                  <h2 id="legacy-title" className="text-base font-medium text-text-secondary">Conexiones anteriores</h2>
                  <p className="text-base text-text-secondary">
                    Hojas que has conectado antes. Puedes actualizarlas ahora, o eliminarlas y volver a conectarlas para elegir cada cuánto se actualizan.
                  </p>
                </div>
                {legacy.map((c) => (
                  <LegacyConnectionCard
                    key={c.connection_id}
                    connection={c}
                    accountReconnect={!!c.account_id && reconnectIds.has(c.account_id)}
                    busy={!!s.legacyBusy[c.connection_id]}
                    highlighted={flashId === `conn-${c.connection_id}`}
                    extraActions={c.field_mappings ? listingMenu([c]) : undefined}
                    onSync={() => void s.syncLegacy(c.connection_id)}
                    onReconnect={async () => {
                      const ok = await s.removeConnection(c.connection_id);
                      if (!ok) return;
                      const again = () => (c.source === "excel" ? addExcel() : setPicker({ query: c.spreadsheet_name }));
                      toast.message(`Eliminaste «${c.spreadsheet_name} · ${c.sheet_name}».`, { action: { label: "Conectar de nuevo", onClick: again } });
                      again();
                    }}
                  />
                ))}
              </section>
            )}

            {is_owner && s.accounts.length > 0 && (
              <section aria-labelledby="accounts-title" className="space-y-3">
                <h2 id="accounts-title" className="text-base font-medium text-text-secondary">Cuentas de Google</h2>
                <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-card">
                  {s.accounts.map((a) => (
                    <li key={a.account_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="flex min-w-0 flex-wrap items-center gap-3">
                        <span className="break-all text-base font-medium">{a.google_account_email}</span>
                        {a.reconnect_required ? <StatusPill tone="bad">Reconecta tu cuenta de Google</StatusPill> : null}
                      </div>
                      <div className="flex gap-2">
                        {a.reconnect_required && <Button variant="secondary" type="button" onClick={() => startGoogle(false)} disabled={s.connectingGoogle} aria-label={`Reconectar cuenta: ${a.google_account_email}`}>Reconectar cuenta</Button>}
                        <Button type="button" variant="danger" onClick={() => setDisconnecting(a)} aria-label={`Desconectar: ${a.google_account_email}`}>Desconectar</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {s.manualLogsFailed && (
              <p role="status" className="rounded-card border border-border bg-surface-sidebar p-4 text-base">
                No pudimos cargar las cargas a mano, así que el historial no las incluye por ahora. Recarga la página para volver a intentarlo.
              </p>
            )}
            {s.importsFailed ? (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-danger-border bg-danger-subtle p-4 text-base text-danger">
                <p>No pudimos cargar el historial. Prueba de nuevo.</p>
                <Button type="button" variant="secondary" onClick={() => void s.refresh()}>Probar de nuevo</Button>
              </div>
            ) : (
              <SourcesHistory
                imports={importRows}
                manual={manual}
                onLoadValues={ownerEmpty && !s.sourceEnabled ? undefined : () => navigate("/metrics?tab=explorer")}
                workbooks={workbookNames}
                filter={filter}
                workbook={workbook}
                canUndo={is_owner}
                hasMoreRemote={s.hasMoreImports}
                loadingMore={s.loadingMoreImports}
                onLoadMore={() => void s.loadMoreImports()}
                onFilter={(f) => setParam("tipo", f === "all" ? null : f, true)}
                onWorkbook={(w) => setParam("planilla", w, true)}
                onUndo={(id) => setParam("deshacer", id)}
              />
            )}
          </>
        )}
      </div>

      <GooglePickerDialog
        open={picker !== null}
        companyId={company_id}
        accounts={s.accounts}
        sourceEnabled={s.sourceEnabled}
        connecting={s.connectingGoogle}
        initialQuery={picker?.query}
        onOpenChange={(o) => !o && setPicker(null)}
        loadedIds={new Set(s.targets.map((t) => t.spreadsheet_id))}
        onConnect={() => startGoogle(true)}
        onPick={(p) => {
          setPicker(null);
          setFlow({ google: p });
        }}
      />

      <ScheduleDialog
        target={scheduleTarget}
        open={!!scheduleTarget}
        busy={scheduleTarget ? !!s.busyTargets[scheduleTarget.target_id] : false}
        onOpenChange={(o) => !o && setParam("programar", null)}
        onSave={async (req) => {
          const res = await s.saveSettings(req);
          if (res.ok) toast.success("Actualización guardada.");
          return res;
        }}
        onReview={() => scheduleTarget && goReview(scheduleTarget.target_id)}
        onReanalyze={() => {
          if (!scheduleTarget) return;
          setParam("programar", null);
          reanalyze(scheduleTarget);
        }}
      />

      <ReviewSheet
        target={reviewTarget}
        open={!!reviewTarget}
        busy={reviewTarget ? !!s.busyTargets[reviewTarget.target_id] : false}
        resolvedNote={reviewNote}
        onOpenChange={(o) => {
          if (!o) {
            setReviewNote(null);
            setParam("revisar", null);
          }
        }}
        onReanalyze={() => reviewTarget && reanalyze(reviewTarget)}
        onRecheck={() => reviewTarget && void recheck(reviewTarget)}
      />

      {undoId && is_owner && (
        <UndoImportDialog
          kind={s.imports.find((i) => i.confirmation_id === undoId)?.origin === "resync" ? "update" : "load"}
          companyId={company_id}
          importLogId={undoId}
          open
          onOpenChange={(o) => !o && setParam("deshacer", null)}
          onUndone={() => void s.refresh()}
          nameOf={nameOf}
        />
      )}

      <EntityAliasesDialog open={aliasesOpen} onOpenChange={setAliasesOpen} companyId={company_id} />
      {resolveConn && (
        <EntityResolutionDialog
          open
          onOpenChange={(o) => !o && setResolveConn(null)}
          companyId={company_id}
          connectionId={resolveConn.connection_id}
          fields={resolveConn.field_mappings ?? []}
          onResolved={() => void s.refresh()}
        />
      )}
      {dupConn && (
        <DuplicateTransactionsDialog
          open
          onOpenChange={(o) => !o && setDupConn(null)}
          companyId={company_id}
          connectionId={dupConn.connection_id}
          connectionLabel={`${dupConn.spreadsheet_name} · ${dupConn.sheet_name}`}
        />
      )}
      <ConfirmationDialog
        open={!!removingExcel}
        onOpenChange={(o) => !o && setRemovingExcel(null)}
        title={`Eliminar «${removingExcel?.fileName ?? ""}»`}
        description="Se eliminan los listados guardados de este archivo. Los valores mensuales que ya están en Métricas no cambian, y si quieres quitarlos puedes deshacer la carga desde el historial. Esta acción no se puede deshacer."
        confirmLabel="Eliminar archivo"
        variant="destructive"
        onConfirm={async () => {
          const load = removingExcel;
          setRemovingExcel(null);
          if (!load) return;
          for (const c of regionConnectionsFor(s.connections, { fileName: load.fileName })) await s.removeConnection(c.connection_id);
        }}
      />
      <ConfirmationDialog
        open={!!disconnecting}
        onOpenChange={(o) => !o && setDisconnecting(null)}
        title="Desconectar cuenta de Google"
        description={`Se revoca el acceso de CloudValley a ${disconnecting?.google_account_email ?? "esta cuenta"}. Las planillas que has cargado desde ahí dejan de actualizarse hasta que la reconectes, y tus valores cargados siguen en Métricas.`}
        confirmLabel="Desconectar cuenta"
        variant="destructive"
        onConfirm={async () => {
          if (disconnecting) await s.disconnectAccount(disconnecting);
          setDisconnecting(null);
        }}
      />
    </AppLayout>
  );
}
