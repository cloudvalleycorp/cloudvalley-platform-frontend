import { track } from "@/lib/analytics";
import { safeHttpUrl } from "@/lib/safeUrl";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { NoMembershipScreen, NoMembershipBanner } from "@/components/NoMembershipScreen";
import { LoadingState } from "@/components/LoadingState";
import { EmptyState } from "@/components/EmptyState";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { entityWords, handleMembershipError } from "@/lib/membership";
import {
  REQUEST_CONNECTION_URL,
  LIST_CONNECTIONS_URL,
  DECIDE_CONNECTION_URL,
  UPDATE_CONNECTION_URL,
  LIST_CONNECTION_TARGETS_URL,
  STARTUP_PENDING_APPROVAL,
  connectionFailureMessage,
  isRetryableConnectionFailure,
  readConnectionFailure,
  type Connection,
  type ConnectionTarget,
} from "@/lib/connections";
import { useFundConnectGate } from "@/lib/fundPlan";
import { FundInvitationsSection } from "@/components/connections/FundInvitationsSection";
import { FundCohortsDialog } from "@/components/connections/FundCohortsDialog";
import { ConnectionCohort } from "@/components/connections/ConnectionCohort";
import { CohortFilterSelect } from "@/components/investor/CohortFilterSelect";
import { useCohortParam } from "@/hooks/useCohortFilter";
import { useFundCohortsQuery, matchesCohortFilter } from "@/lib/fundCohorts";
import { FundSeatsSection } from "@/components/seats/FundSeatsSection";
import { redirectToLogin } from "@/lib/navigation";
import { errorStatus } from "@/lib/loadError";
import { LoadError } from "@/components/LoadError";
import { AnchorBlock } from "@/components/AnchorBlock";
import { useSectionAnchor } from "@/hooks/useSectionAnchor";
import { LIST_FINANCIAL_REPORT_SHARES_URL, type ReportShare } from "@/lib/financialReports";
import { toast } from "sonner";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { FundProfilePanel, type FundTaskSummary } from "@/components/connections/FundProfilePanel";
import { useRoadmap } from "@/hooks/useRoadmap";
import { Building2, Landmark, Search, Plus, Check, Clock, Unlink, Pencil, Share2, Globe, Linkedin, ChevronDown, Tags, type LucideIcon } from "lucide-react";

// Logo + vertical/website/LinkedIn de la contraparte — bonus que backend
// entregó junto al paquete de logos de fondo/portfolio (2026-09-19), sin
// pedirlo puntualmente. Especialmente valioso en solicitudes pendientes:
// antes no había ninguna forma de ver el perfil de quien pide conectarse
// antes de decidir aceptar/rechazar.
function CounterpartAvatar({ logoUrl, icon: Icon }: { logoUrl: string | null; icon: LucideIcon }) {
  return (
    <Avatar className="h-10 w-10 rounded-md shrink-0">
      <AvatarImage src={logoUrl ?? undefined} alt="" />
      <AvatarFallback className="rounded-md bg-surface">
        <Icon size={16} strokeWidth={1.5} />
      </AvatarFallback>
    </Avatar>
  );
}

// Los enlaces vienen de datos que cargó la otra organización: solo se enlazan si empiezan con http:// o https://.
export function CounterpartLinks({ connection }: { connection: Connection }) {
  const website = safeHttpUrl(connection.counterpart_website_url);
  const linkedin = safeHttpUrl(connection.counterpart_linkedin_url);
  if (!connection.counterpart_vertical && !website && !linkedin) {
    return null;
  }
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
      {connection.counterpart_vertical && <span className="truncate">{connection.counterpart_vertical}</span>}
      {website && (
        <a
          href={website}
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-foreground transition-colors shrink-0"
          aria-label={`Sitio web de ${connection.counterpart_name}`}
        >
          <Globe size={12} strokeWidth={1.5} />
        </a>
      )}
      {linkedin && (
        <a
          href={linkedin}
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-foreground transition-colors shrink-0"
          aria-label={`LinkedIn de ${connection.counterpart_name}`}
        >
          <Linkedin size={12} strokeWidth={1.5} />
        </a>
      )}
    </div>
  );
}

const HISTORY_STATUS_LABEL: Partial<Record<Connection["status"], string>> = {
  disconnected: "Desconectada",
  rejected: "Rechazada",
  cancelled: "Cancelada",
  expired: "Invitación vencida",
};

const CONNECTION_BLOCKS = ["solicitudes", "enviadas", "activas", "seats", "historial"] as const;

export default function Connections() {
  const { user, loading, role, isAdmin, company_id, fund_id, email, is_owner } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [reopen, setReopen] = useState(false);

  const isFundSide = role === "investor";
  const myOrgId = isFundSide ? fund_id : company_id;
  const counterpartWords = entityWords(!isFundSide); // opposite entity: startup asks about "fondo", fondo asks about "startup"

  const [connections, setConnections] = useState<Connection[]>([]);
  const [loadingConnections, setLoadingConnections] = useState(true);

  const loadConnections = async () => {
    setLoadingConnections(true);
    try {
      const res = await fetch(LIST_CONNECTIONS_URL, { credentials: "include" });
      if (await handleMembershipError(res)) {
        setConnections([]);
        return;
      }
      const data = await res.json();
      setConnections(Array.isArray(data?.connections) ? data.connections : []);
    } catch {
      toast.error("No se pudieron cargar las conexiones");
    } finally {
      setLoadingConnections(false);
    }
  };

  useEffect(() => {
    if (!myOrgId) return;
    loadConnections();
  }, [myOrgId]);

  // Reportes que YO (startup) compartí con cada conexión — solo aplica del
  // lado startup, un fondo no tiene reportes propios para compartir.
  const [reportShares, setReportShares] = useState<ReportShare[]>([]);
  useEffect(() => {
    if (isFundSide || !is_owner || !company_id) return;
    (async () => {
      try {
        const res = await fetch(`${LIST_FINANCIAL_REPORT_SHARES_URL}?company_id=${encodeURIComponent(company_id)}`, {
          credentials: "include",
        });
        if (!res.ok) return;
        const data = await res.json();
        setReportShares(Array.isArray(data?.shares) ? data.shares : []);
      } catch {
        // silencioso — es informativo, no bloquea nada
      }
    })();
  }, [isFundSide, is_owner, company_id]);

  const reportNamesByConnection = reportShares.reduce<Record<string, string[]>>((acc, s) => {
    (acc[s.connection_id] ??= []).push(s.report_name);
    return acc;
  }, {});

  const received = useMemo(() => connections.filter((c) => c.status === "pending" && c.direction === "received"), [connections]);
  const sent = useMemo(
    () => connections.filter((c) => c.status === "pending" && c.direction === "sent"),
    [connections]
  );
  const activeAll = useMemo(() => connections.filter((c) => c.status === "connected"), [connections]);
  // Cohorte del fondo: lista propia (dueño y miembros leen), filtro en la URL (?cohorte=) y gestión de la lista.
  const fundCohorts = useFundCohortsQuery(isFundSide && !!fund_id);
  const { selected: cohortSelected, setSelected: setCohortSelected } = useCohortParam(fundCohorts.data ?? [], fundCohorts.isSuccess);
  const [cohortsOpen, setCohortsOpen] = useState(false);
  const active = useMemo(
    () => (isFundSide && cohortSelected ? activeAll.filter((c) => matchesCohortFilter(c.fund_cohort, cohortSelected)) : activeAll),
    [activeAll, isFundSide, cohortSelected],
  );
  // Historial (F.5, D96): conexiones que ya no están vivas, con su estado y fecha. Aparte y colapsado.
  const history = useMemo(
    () =>
      connections
        .filter((c) => c.status === "disconnected" || c.status === "rejected" || c.status === "cancelled" || c.status === "expired")
        .sort((a, b) => (b.responded_at ?? b.created_at).localeCompare(a.responded_at ?? a.created_at)),
    [connections],
  );
  const relatedStatus = useMemo(() => {
    const m = new Map<string, "pending" | "connected">();
    for (const c of connections) {
      if (c.status === "pending" || c.status === "connected") m.set(c.counterpart_id, c.status);
    }
    return m;
  }, [connections]);

  // Fondo sin cupo, con plan vencido o sin plan: aprobar e invitar se deshabilitan y la causa se lee en pantalla.
  // El servidor igual rechaza con 409 `connection_limit_reached` o 403 `plan_expired`: esto solo explica por qué.
  const gate = useFundConnectGate(isFundSide && !!fund_id);
  const noSlotsCause = isFundSide ? gate.cause : null;

  // Error de conexión según quién mira: la startup nunca ve tope ni plan del fondo; el fondo ve la causa formal.
  const failWith = async (res: Response, retry?: () => void) => {
    if (res.status === 401) {
      redirectToLogin();
      return;
    }
    const failure = await readConnectionFailure(res);
    const message = connectionFailureMessage(failure, isFundSide ? "fund" : "startup");
    toast.error(message, retry && isRetryableConnectionFailure(failure) ? { action: { label: "Reintentar", onClick: retry } } : undefined);
    if (failure.code === "connection_state_changed" || failure.code === "invitation_unavailable" || failure.code === "connection_exists") {
      setApproveTarget(null);
      loadConnections();
    }
  };

  // Perfil del fondo (F.2): enlace profundo `?panel=fondo-<id del fondo>`.
  const [searchParams, setSearchParams] = useSearchParams();
  useSectionAnchor(CONNECTION_BLOCKS, !loadingConnections);
  const panelParam = searchParams.get("panel");
  const openFundId = !isFundSide && panelParam?.startsWith("fondo-") ? panelParam.slice("fondo-".length) : null;
  const openFundConnection = openFundId ? active.find((c) => c.counterpart_id === openFundId) ?? null : null;
  const setFundPanel = (fundId: string | null) =>
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (fundId) p.set("panel", `fondo-${fundId}`);
        else p.delete("panel");
        return p;
      },
      { replace: !fundId },
    );
  // Si el enlace apunta a un fondo sin conexión viva no se abre nada en silencio: se avisa y se limpia.
  useEffect(() => {
    if (openFundId && !loadingConnections && !openFundConnection) {
      toast.info("No encontramos una conexión activa con ese fondo.");
      setFundPanel(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openFundId, loadingConnections, openFundConnection]);

  // Tareas que cada fondo le pidió a la startup (el Roadmap ya las trae con fund_id).
  const roadmap = useRoadmap(!isFundSide ? company_id ?? null : null);
  const tasksByFund = useMemo(() => {
    const m = new Map<string, FundTaskSummary>();
    for (const t of roadmap.tasks) {
      if (t.scope !== "fund" || !t.fund_id) continue;
      const cur = m.get(t.fund_id) ?? { requested: 0, pending: 0, done: 0 };
      cur.requested += 1;
      if (t.status === "done") cur.done += 1;
      else cur.pending += 1;
      m.set(t.fund_id, cur);
    }
    return m;
  }, [roadmap.tasks]);

  const [busyId, setBusyId] = useState<string | null>(null);
  const decide = async (connection_id: string, decision: "approve" | "reject" | "cancel" | "disconnect", successMsg: string) => {
    setBusyId(connection_id);
    try {
      const res = await fetch(DECIDE_CONNECTION_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connection_id, decision }),
      });
      if (!res.ok) {
        await failWith(res, () => void decide(connection_id, decision, successMsg));
        return;
      }
      if (decision === "approve") track("connection_established");
      toast.success(successMsg);
      setDisconnectTarget(null);
      setApproveTarget(null);
      loadConnections();
    } catch {
      toast.error("No se pudo procesar la conexión");
    } finally {
      setBusyId(null);
    }
  };

  const [disconnectTarget, setDisconnectTarget] = useState<Connection | null>(null);
  const [approveTarget, setApproveTarget] = useState<Connection | null>(null);

  // Batch/año — solo lo edita el owner del lado fondo (backend: es quien
  // clasifica a sus startups en un cohort, no al revés).
  const [editingBatch, setEditingBatch] = useState<Connection | null>(null);
  const [batchInput, setBatchInput] = useState("");
  const [yearInput, setYearInput] = useState("");
  const [savingBatch, setSavingBatch] = useState(false);

  const openBatchEdit = (c: Connection) => {
    setEditingBatch(c);
    setBatchInput(c.batch ?? "");
    setYearInput(c.year != null ? String(c.year) : "");
  };

  const submitBatchEdit = async () => {
    if (!editingBatch) return;
    setSavingBatch(true);
    try {
      const res = await fetch(UPDATE_CONNECTION_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connection_id: editingBatch.connection_id,
          batch: batchInput.trim() || null,
          year: yearInput.trim() ? Number(yearInput.trim()) : null,
        }),
      });
      if (await handleMembershipError(res)) return;
      toast.success("Lote y año actualizados");
      setEditingBatch(null);
      loadConnections();
    } catch {
      toast.error("No se pudo actualizar el lote y el año");
    } finally {
      setSavingBatch(false);
    }
  };

  // Solicitar conexión
  const [browseOpen, setBrowseOpen] = useState(false);
  const [orgSearch, setOrgSearch] = useState("");
  const [targets, setTargets] = useState<ConnectionTarget[]>([]);
  const [loadingTargets, setLoadingTargets] = useState(false);
  const [targetsError, setTargetsError] = useState(false);
  const [applyingTo, setApplyingTo] = useState<ConnectionTarget | null>(null);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!browseOpen) return;
    setLoadingTargets(true);
    setTargetsError(false);
    (async () => {
      try {
        const res = await fetch(LIST_CONNECTION_TARGETS_URL, { credentials: "include" });
        if (!res.ok) {
          setTargets([]);
          setTargetsError(true);
          return;
        }
        const data = await res.json();
        setTargets(Array.isArray(data?.targets) ? data.targets : []);
      } catch {
        setTargets([]);
        setTargetsError(true);
      } finally {
        setLoadingTargets(false);
      }
    })();
  }, [browseOpen]);

  const filteredTargets = useMemo(() => {
    const q = orgSearch.trim().toLowerCase();
    if (!q) return targets;
    return targets.filter((t) => t.name.toLowerCase().includes(q));
  }, [targets, orgSearch]);

  const submitRequest = async () => {
    if (!applyingTo) return;
    setSubmitting(true);
    try {
      const res = await fetch(REQUEST_CONNECTION_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target_id: applyingTo.id, message: message.trim() || undefined }),
      });
      if (!res.ok) {
        await failWith(res, () => void submitRequest());
        return;
      }
      toast.success(isFundSide ? `Invitación enviada a ${applyingTo.name}` : `Solicitud enviada a ${applyingTo.name}`);
      setApplyingTo(null);
      setMessage("");
      setBrowseOpen(false);
      loadConnections();
    } catch {
      toast.error("No se pudo enviar la solicitud");
    } finally {
      setSubmitting(false);
    }
  };

  // Tarjeta de una solicitud recibida (función de render, sin hooks: la usan la cola de enlaces y las solicitudes de siempre).
  const renderReceived = (c: Connection) => (
    <div key={c.connection_id} className="border border-border rounded-lg p-4 bg-card flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <CounterpartAvatar logoUrl={c.counterpart_logo_url} icon={CounterpartIcon} />
        <div className="min-w-0">
          <div className="font-medium truncate">{c.counterpart_name}</div>
          <CounterpartLinks connection={c} />
          {c.message && <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{c.message}</p>}
          <div className="text-xs text-muted-foreground mt-1">
            {c.requested_by_name} · {new Date(c.created_at).toLocaleDateString("es-AR")}
          </div>
        </div>
      </div>
      {is_owner && (
        <div className="flex items-center gap-2 sm:shrink-0">
          <Button
            size="sm"
            variant="outline"
            disabled={busyId === c.connection_id}
            onClick={() => decide(c.connection_id, "reject", "Solicitud rechazada")}
          >
            Rechazar
          </Button>
          <Button
            size="sm"
            disabled={busyId === c.connection_id || !!noSlotsCause}
            aria-describedby={noSlotsCause ? "no-slots-cause" : undefined}
            onClick={() => setApproveTarget(c)}
          >
            Aprobar
          </Button>
        </div>
      )}
    </div>
  );

  if (loading) return <LoadingState variant="fullScreen" />;
  if (!user) return <LoginRedirect />;
  if (isAdmin) return <Navigate to="/admin" replace />;

  if (!myOrgId) {
    if (!dismissed || reopen) {
      return (
        <AppLayout>
          <NoMembershipScreen
            role={isFundSide ? "investor" : "user"}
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
        <div className="max-w-6xl mx-auto px-8 py-12">
          <NoMembershipBanner role={isFundSide ? "investor" : "user"} onOpen={() => setReopen(true)} />
          <EmptyState
            icon={isFundSide ? Building2 : Landmark}
            title="No hay conexiones para mostrar."
            description={`Vas a poder conectar con ${counterpartWords.noun}s apenas te unas a ${isFundSide ? "un fondo" : "una startup"}.`}
          />
        </div>
      </AppLayout>
    );
  }

  const CounterpartIcon = isFundSide ? Building2 : Landmark;

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto px-8 py-12 space-y-8">
        <PageHeader
          size="compact"
          title="Conexiones"
          subtitle={`Conexiones institucionales con ${counterpartWords.noun}s.`}
          action={
            is_owner && (
              <Button onClick={() => setBrowseOpen(true)} disabled={!!noSlotsCause} aria-describedby={noSlotsCause ? "no-slots-cause" : undefined}>
                <Plus size={14} className="mr-1" /> Solicitar conexión
              </Button>
            )
          }
        />

        {noSlotsCause && (
          <p id="no-slots-cause" role="status" className="rounded-lg border border-border bg-surface px-4 py-3 text-sm">
            {noSlotsCause} Las solicitudes recibidas quedan pendientes hasta que haya lugares disponibles.
          </p>
        )}

        {loadingConnections ? (
          <LoadingState />
        ) : (
          <>
            {received.length > 0 && (
              <AnchorBlock id="solicitudes" label="Solicitudes recibidas">
{(copyLink) => (
              <section>
                <div className="flex items-center justify-between gap-2 mb-3">
<h3 className="text-xs font-medium text-foreground uppercase tracking-wide">
                  Solicitudes recibidas ({received.length})
</h3>
{copyLink}
</div>
                <div className="space-y-2">{received.map((c) => renderReceived(c))}</div>
              </section>
)}
              </AnchorBlock>
            )}

            {sent.length > 0 && (
              <AnchorBlock id="enviadas" label="Solicitudes enviadas">
{(copyLink) => (
              <section>
                <div className="flex items-center justify-between gap-2 mb-3">
<h3 className="text-xs font-medium text-foreground uppercase tracking-wide">
                  Solicitudes enviadas ({sent.length})
</h3>
{copyLink}
</div>
                <div className="space-y-2">
                  {sent.map((c) => (
                    <div key={c.connection_id} className="border border-border rounded-lg p-4 bg-card flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <CounterpartAvatar logoUrl={c.counterpart_logo_url} icon={CounterpartIcon} />
                        <div className="min-w-0">
                          <div className="font-medium truncate">{c.counterpart_name}</div>
                          <CounterpartLinks connection={c} />
                          <div className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                            <Clock size={11} strokeWidth={1.5} />{" "}
                            {isFundSide ? "Pendiente de aprobación de la startup" : STARTUP_PENDING_APPROVAL} · {new Date(c.created_at).toLocaleDateString("es-AR")}
                          </div>
                        </div>
                      </div>
                      {is_owner && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="self-start sm:self-auto sm:shrink-0"
                          disabled={busyId === c.connection_id}
                          onClick={() => decide(c.connection_id, "cancel", "Solicitud cancelada")}
                        >
                          Cancelar
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </section>
)}
              </AnchorBlock>
            )}

            <AnchorBlock id="activas" label="Conexiones activas">
{(copyLink) => (
            <section>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
<h3 className="text-xs font-medium text-foreground uppercase tracking-wide">
                  Conexiones activas {active.length > 0 && `(${active.length})`}
                </h3>
{copyLink}
</div>
                {isFundSide && (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    {activeAll.length > 0 && <CohortFilterSelect cohorts={fundCohorts.data ?? []} value={cohortSelected} onChange={setCohortSelected} />}
                    <Button size="sm" variant="outline" onClick={() => setCohortsOpen(true)}>
                      <Tags size={14} className="mr-1" aria-hidden="true" /> {is_owner ? "Administrar cohortes" : "Ver cohortes"}
                    </Button>
                  </div>
                )}
              </div>
              {isFundSide && fundCohorts.isError && (
                <LoadError what="el filtro de cohortes" status={errorStatus(fundCohorts.error)} onRetry={() => void fundCohorts.refetch()} forbiddenHint="Si crees que es un error, pide acceso al dueño de tu fondo." className="mb-3 p-4" />
              )}
              {active.length === 0 && activeAll.length > 0 ? (
                <EmptyState
                  icon={Tags}
                  title="Ninguna conexión activa tiene esta cohorte."
                  action={{ label: "Ver todas las cohortes", onClick: () => setCohortSelected(undefined) }}
                  className="p-8"
                />
              ) : active.length === 0 ? (
                <EmptyState
                  icon={CounterpartIcon}
                  title={`Todavía no hay conexiones activas con ${counterpartWords.no} ${counterpartWords.noun}.`}
                  description={
                    is_owner
                      ? `Solicita una conexión para empezar a compartir información con ${counterpartWords.a} ${counterpartWords.noun}.`
                      : undefined
                  }
                  action={is_owner && !noSlotsCause ? { label: "Solicitar conexión", onClick: () => setBrowseOpen(true) } : undefined}
                  className="p-8"
                />
              ) : (
                <div className="space-y-2">
                  {active.map((c) => (
                    <div key={c.connection_id} className="border border-border rounded-lg p-4 bg-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <CounterpartAvatar logoUrl={c.counterpart_logo_url} icon={CounterpartIcon} />
                        <div className="min-w-0">
                          <div className="font-medium truncate">
                            {isFundSide ? (
                              // F.5: la tarjeta lleva a la ficha de la startup.
                              <Link to={`/companies/${c.counterpart_id}`} className="hover:underline">
                                {c.counterpart_name}
                              </Link>
                            ) : (
                              c.counterpart_name
                            )}
                          </div>
                          <CounterpartLinks connection={c} />
                          <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1 flex-wrap">
                            <Check size={11} strokeWidth={1.5} /> Conectado
                            {c.responded_at && ` · ${new Date(c.responded_at).toLocaleDateString("es-AR")}`}
                            {c.batch && ` · ${c.batch}`}
                            {c.year && ` · ${c.year}`}
                          </div>
                          <ConnectionCohort connection={c} isFundSide={isFundSide} isOwner={!!is_owner} fundCohorts={fundCohorts.data} onChanged={() => { loadConnections(); void fundCohorts.refetch(); }} />
                          {!isFundSide && is_owner && (
                            <div className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                              <Share2 size={11} strokeWidth={1.5} />
                              {reportNamesByConnection[c.connection_id]?.length
                                ? `Reportes compartidos: ${reportNamesByConnection[c.connection_id].join(", ")}`
                                : "Sin reportes compartidos"}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {isFundSide ? (
                          <Button size="sm" variant="outline" asChild>
                            <Link to={`/companies/${c.counterpart_id}`} aria-label={`Ver la ficha de ${c.counterpart_name}`}>
                              Ver ficha
                            </Link>
                          </Button>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => setFundPanel(c.counterpart_id)} aria-label={`Ver el perfil de ${c.counterpart_name}`}>
                            Ver perfil
                          </Button>
                        )}
                        {is_owner && isFundSide && (
                          <Button size="sm" variant="ghost" onClick={() => openBatchEdit(c)}>
                            <Pencil size={12} className="mr-1" /> Lote y año
                          </Button>
                        )}
                        {is_owner && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-muted-foreground hover:text-destructive-dark"
                            onClick={() => setDisconnectTarget(c)}
                          >
                            <Unlink size={12} className="mr-1" /> Eliminar conexión
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
)}
              </AnchorBlock>

            {isFundSide && <FundInvitationsSection isOwner={!!is_owner} planCauseShownAbove={!!noSlotsCause} />}

            {isFundSide && (
              <AnchorBlock id="seats" label="Seats Premium">
                {(copyLink) => <FundSeatsSection isOwner={!!is_owner} headerAction={copyLink} />}
              </AnchorBlock>
            )}

            {history.length > 0 && (
              <AnchorBlock id="historial" label="Historial de conexiones">
{(copyLink) => (
              <Collapsible asChild>
                <section>
                  <div className="flex items-center justify-between gap-2">
<CollapsibleTrigger className="group flex min-h-11 items-center gap-1.5 text-xs font-medium text-foreground uppercase tracking-wide">
                    <ChevronDown size={14} className="transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
                    Historial de conexiones ({history.length})
                  </CollapsibleTrigger>
{copyLink}
</div>
                  <CollapsibleContent>
                    <ul className="space-y-2 mt-2" aria-label="Historial de conexiones">
                      {history.map((c) => (
                        <li key={c.connection_id} className="border border-border rounded-lg p-3 bg-card flex items-center justify-between gap-3">
                          <span className="font-medium truncate min-w-0">{c.counterpart_name}</span>
                          <span className="text-xs text-muted-foreground shrink-0">
                            {HISTORY_STATUS_LABEL[c.status]} · {new Date(c.responded_at ?? c.created_at).toLocaleDateString("es-AR")}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </CollapsibleContent>
                </section>
              </Collapsible>
)}
              </AnchorBlock>
            )}
          </>
        )}
      </div>

      {openFundConnection && (
        <FundProfilePanel
          connection={openFundConnection}
          sharedReports={is_owner ? reportNamesByConnection[openFundConnection.connection_id] ?? [] : null}
          tasks={roadmap.loading ? null : tasksByFund.get(openFundConnection.counterpart_id) ?? { requested: 0, pending: 0, done: 0 }}
          tasksFailed={roadmap.error}
          onClose={() => setFundPanel(null)}
        />
      )}

      {isFundSide && <FundCohortsDialog open={cohortsOpen} onOpenChange={(o) => { setCohortsOpen(o); if (!o) loadConnections(); }} isOwner={!!is_owner} />}

      <FormDialog
        open={browseOpen}
        onOpenChange={(o) => {
          setBrowseOpen(o);
          if (!o) setOrgSearch("");
        }}
        title={`Buscar ${counterpartWords.a} ${counterpartWords.noun}`}
        footer={
          <Button variant="ghost" onClick={() => setBrowseOpen(false)}>
            Cerrar
          </Button>
        }
      >
        <div className="relative">
          <Search size={14} strokeWidth={1.5} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={orgSearch}
            onChange={(e) => setOrgSearch(e.target.value)}
            placeholder={`Buscar ${counterpartWords.noun}…`}
            aria-label={`Buscar ${counterpartWords.noun}`}
            className="pl-9"
          />
        </div>
        <div className="max-h-80 overflow-y-auto divide-y divide-border border border-border rounded-md">
          {loadingTargets ? (
            <div className="p-4">
              <LoadingState />
            </div>
          ) : targetsError ? (
            <div className="p-4 text-sm text-destructive-dark text-center" aria-live="polite">
              No pudimos cargar la lista de {counterpartWords.noun}s. Es un problema temporal de la plataforma, no
              tuyo. Contacta a CloudValley si se repite.
            </div>
          ) : filteredTargets.length === 0 ? (
            <div className="p-4 text-sm text-muted-foreground text-center">Sin resultados.</div>
          ) : (
            filteredTargets.map((t) => {
              const status = relatedStatus.get(t.id);
              return (
                <div key={t.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <span className="text-sm truncate">{t.name}</span>
                  {status === "connected" ? (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0">
                      <Check size={11} strokeWidth={1.5} /> Conectado
                    </span>
                  ) : status === "pending" ? (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0">
                      <Clock size={11} strokeWidth={1.5} /> Pendiente
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0"
                      disabled={!!noSlotsCause}
                      onClick={() => {
                        setApplyingTo(t);
                        setMessage("");
                      }}
                    >
                      Solicitar
                    </Button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </FormDialog>

      <FormDialog
        open={!!applyingTo}
        onOpenChange={(o) => !o && setApplyingTo(null)}
        title={`Solicitar conexión con ${applyingTo?.name}`}
        description="Se notificará por correo a los owners de la organización. Si aprueban, la conexión queda activa."
        onSubmit={submitRequest}
        submitLabel={submitting ? "Enviando…" : "Enviar solicitud"}
        busy={submitting}
      >
        <Textarea
          placeholder="Mensaje (opcional)"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={4}
        />
      </FormDialog>

      <ConfirmationDialog
        open={!!approveTarget}
        onOpenChange={(open) => !open && setApproveTarget(null)}
        title="Aprobar conexión"
        description={
          isFundSide ? (
            <>
              Al aprobar, vas a ver lo que{" "}
              <span className="text-foreground font-medium">{approveTarget?.counterpart_name}</span> publique y te comparta:
              sus reportes compartidos, los documentos del Data Room que te comparta y el valor de las métricas que vincule
              a los requisitos de tu fondo. Puedes desconectarla cuando quieras.
            </>
          ) : (
            <>
              Al aprobar,{" "}
              <span className="text-foreground font-medium">{approveTarget?.counterpart_name}</span> verá los reportes y
              documentos que le compartas, y el valor en vivo de las métricas que vincules a sus requisitos, de todos los
              períodos, hasta que las desvincules. Una métrica oculta por privacidad no se le muestra mientras esté oculta.
              Puedes desconectarlo cuando quieras.
            </>
          )
        }
        confirmLabel="Aprobar"
        busy={busyId === approveTarget?.connection_id}
        onConfirm={() => approveTarget && decide(approveTarget.connection_id, "approve", "Conexión aprobada")}
      />

      <FormDialog
        open={!!editingBatch}
        onOpenChange={(o) => !o && setEditingBatch(null)}
        title={`Lote y año de ${editingBatch?.counterpart_name}`}
        onSubmit={submitBatchEdit}
        submitLabel={savingBatch ? "Guardando…" : "Guardar"}
        busy={savingBatch}
      >
        <FormField label="Lote" htmlFor="connection-batch">
          <Input
            id="connection-batch"
            value={batchInput}
            onChange={(e) => setBatchInput(e.target.value)}
            placeholder="Ej: 2026-A"
          />
        </FormField>
        <FormField label="Año" htmlFor="connection-year">
          <Input
            id="connection-year"
            type="number"
            value={yearInput}
            onChange={(e) => setYearInput(e.target.value)}
            placeholder="Ej: 2026"
          />
        </FormField>
      </FormDialog>

      <ConfirmationDialog
        open={!!disconnectTarget}
        onOpenChange={(open) => !open && setDisconnectTarget(null)}
        title="Eliminar conexión"
        description={
          <>
            ¿Eliminar la conexión con{" "}
            <span className="text-foreground font-medium">{disconnectTarget?.counterpart_name}</span>? Esta acción
            no se puede deshacer; si quieren reconectar, alguna de las dos partes deberá enviar una nueva
            solicitud.
          </>
        }
        confirmLabel="Eliminar conexión"
        variant="destructive"
        busy={busyId === disconnectTarget?.connection_id}
        onConfirm={() => disconnectTarget && decide(disconnectTarget.connection_id, "disconnect", "Conexión eliminada")}
      />
    </AppLayout>
  );
}
