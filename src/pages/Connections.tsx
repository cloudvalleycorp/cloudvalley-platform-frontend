import { track } from "@/lib/analytics";
import { safeHttpUrl } from "@/lib/safeUrl";
import { LoginRedirect } from "@/components/LoginRedirect";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useSearchParams, useLocation } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { NoMembershipScreen, NoMembershipBanner } from "@/components/NoMembershipScreen";
import { LoadingState } from "@/components/LoadingState";
import { EmptyState } from "@/components/EmptyState";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { useAuth } from "@/contexts/AuthContext";
import { ActionLink, Badge, Button, Card, CardMessage, CardRow, CardRows, IconButton, SearchField, TextAreaField } from "@/components/ds";
import { FormDialog } from "@/components/FormDialog";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { entityWords, handleMembershipError } from "@/lib/membership";
import {
  REQUEST_CONNECTION_URL,
  LIST_CONNECTIONS_URL,
  DECIDE_CONNECTION_URL,
  LIST_CONNECTION_TARGETS_URL,
  STARTUP_PENDING_APPROVAL,
  FUND_PLAN_EXPIRED_CAUSE,
  FUND_PLAN_MISSING_CAUSE,
  connectionFailureMessage,
  isRetryableConnectionFailure,
  readConnectionFailure,
  type Connection,
  type ConnectionTarget,
} from "@/lib/connections";
import { FUND_INVITE_CAUSE_TEXT, fundCauseNotice, useFundConnectGate, useFundInviteGate } from "@/lib/fundPlan";
import { DataTable } from "@/components/DataTable";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FundInvitationsSection } from "@/components/connections/FundInvitationsSection";
import { FundCohortsDialog } from "@/components/connections/FundCohortsDialog";
import { ConnectionCohort } from "@/components/connections/ConnectionCohort";
import { CohortFilterSelect } from "@/components/investor/CohortFilterSelect";
import { useCohortParam } from "@/hooks/useCohortFilter";
import { useFundCohortsQuery, matchesCohortFilter } from "@/lib/fundCohorts";
import { FundSeatsSection } from "@/components/seats/FundSeatsSection";
import { redirectToLogin, originState } from "@/lib/navigation";
import { errorStatus, retryUnlessClientError } from "@/lib/loadError";
import { LoadError } from "@/components/LoadError";
import { AnchorBlock } from "@/components/AnchorBlock";
import { useSectionAnchor } from "@/hooks/useSectionAnchor";
import { fetchReportShares, reportSharesKey } from "@/hooks/useReportsList";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { FundTaskSummary } from "@/components/connections/FundProfilePanel";
import { FundProfileInline } from "@/components/connections/FundProfileInline";
import { useRoadmap } from "@/hooks/useRoadmap";
import { AlertCircle, Building2, Landmark, Plus, Clock, Share2, Globe, Linkedin, ChevronDown, Tags, Mail, MoreVertical, Search, type LucideIcon } from "lucide-react";
import { BrandName } from "@/components/brand/BrandName";
import { withContactLink } from "@/components/plan/withContactLink";
import styles from "@/components/connections/ConnectionCohort.module.css";

const SECTION_TITLE = "text-md font-medium text-text-secondary";
const NOTICE = "rounded-card border border-border bg-surface-sidebar px-4 py-3 text-base text-text";
const META = "text-xs text-text-secondary";
const SLOTS_HELP = "Cada startup conectada usa uno de tus lugares disponibles. Las solicitudes a startups que ya están en CloudValley lo reservan hasta que responden o vencen.";
// Una sola nota para el miembro del fondo en toda la pantalla (invitaciones y seats): Seats Premium ya no repite la suya.
const INVITE_MEMBER_NOTE = "Solo el dueño del fondo envía, reenvía y revoca invitaciones, y asigna y quita cobertura Premium.";


// Logo + vertical/website/LinkedIn de la contraparte — bonus que backend
// entregó junto al paquete de logos de fondo/portfolio (2026-09-19), sin
// pedirlo puntualmente. Especialmente valioso en solicitudes pendientes:
// antes no había ninguna forma de ver el perfil de quien pide conectarse
// antes de decidir aceptar/rechazar.
function CounterpartAvatar({ logoUrl, icon: Icon }: { logoUrl: string | null; icon: LucideIcon }) {
  return (
    <Avatar className="rounded-btn shrink-0">
      <AvatarImage src={logoUrl ?? undefined} alt="" />
      <AvatarFallback className="rounded-btn bg-surface-sidebar text-text-secondary">
        <Icon className={styles.icon} />
      </AvatarFallback>
    </Avatar>
  );
}

// Los enlaces vienen de datos que cargó la otra organización: solo se enlazan si empiezan con http:// o https://.
export function CounterpartLinks({ connection, inline = false }: { connection: Connection; inline?: boolean }) {
  const website = safeHttpUrl(connection.counterpart_website_url);
  const linkedin = safeHttpUrl(connection.counterpart_linkedin_url);
  if (!connection.counterpart_vertical && !website && !linkedin) {
    return null;
  }
  return (
    <div className={`flex items-center gap-2 ${inline ? "shrink-0 " : "mt-1 "}${META}`}>
      {connection.counterpart_vertical && <span className="max-w-field-md truncate" title={connection.counterpart_vertical}>{connection.counterpart_vertical}</span>}
      {website && (
        <Button asChild variant="ghost" size="sm" className="shrink-0">
          <a href={website} target="_blank" rel="noopener noreferrer" aria-label={`Sitio web de ${connection.counterpart_name}`}>
            <Globe aria-hidden="true" />
          </a>
        </Button>
      )}
      {linkedin && (
        <Button asChild variant="ghost" size="sm" className="shrink-0">
          <a href={linkedin} target="_blank" rel="noopener noreferrer" aria-label={`LinkedIn de ${connection.counterpart_name}`}>
            <Linkedin aria-hidden="true" />
          </a>
        </Button>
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

const CONNECTION_BLOCKS = ["requests", "sent", "active", "seats", "history"] as const;

export default function Connections() {
  const { user, loading, role, isAdmin, company_id, fund_id, email, is_owner } = useAuth();
  const location = useLocation();
  const [dismissed, setDismissed] = useState(false);
  const [reopen, setReopen] = useState(false);

  const isFundSide = role === "investor";
  const myOrgId = isFundSide ? fund_id : company_id;
  const counterpartWords = entityWords(!isFundSide); // opposite entity: startup asks about "fondo", fondo asks about "startup"

  const [connections, setConnections] = useState<Connection[]>([]);
  const [loadingConnections, setLoadingConnections] = useState(true);
  // Solo la primera carga reemplaza la pantalla por el indicador. Al recargar se conserva la lista: desmontarla borraba el botón
  // que había abierto un diálogo (el foco caía en <body>) y la posición de lectura.
  const [connectionsLoaded, setConnectionsLoaded] = useState(false);
  const firstLoad = loadingConnections && !connectionsLoaded;
  // Una carga fallida no se confunde con "sin conexiones": se avisa con reintento.
  const [connectionsFailed, setConnectionsFailed] = useState(false);
  const [connectionsStatus, setConnectionsStatus] = useState<number | null>(null);

  const loadConnections = async () => {
    setLoadingConnections(true);
    setConnectionsFailed(false);
    setConnectionsStatus(null);
    try {
      const res = await fetch(LIST_CONNECTIONS_URL, { credentials: "include" });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        // Un fallo (500, 403) no es "sin conexiones": se avisa con reintento y sin botones de acción.
        setConnectionsFailed(true);
        setConnectionsStatus(res.status);
        return;
      }
      const data = await res.json();
      setConnections(Array.isArray(data?.connections) ? data.connections : []);
      setConnectionsLoaded(true);
    } catch {
      setConnectionsFailed(true);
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
  // Una lectura fallida o en curso no se pinta como "sin reportes compartidos" (AUD-187).
  const sharesEnabled = !isFundSide && !!is_owner && !!company_id;
  const sharesQuery = useQuery({
    queryKey: reportSharesKey(company_id ?? null),
    queryFn: () => fetchReportShares(company_id!),
    enabled: sharesEnabled,
    retry: retryUnlessClientError,
  });
  const sharesStatus = sharesQuery.isError ? errorStatus(sharesQuery.error) : null;
  useEffect(() => {
    if (sharesStatus === 401) redirectToLogin();
  }, [sharesStatus]);
  const sharesReady = sharesEnabled && sharesQuery.isSuccess;
  const queryClient = useQueryClient();

  const reportNamesByConnection = (sharesQuery.data ?? []).reduce<Record<string, string[]>>((acc, s) => {
    (acc[s.connection_id] ??= []).push(s.report_name);
    return acc;
  }, {});

  const received = useMemo(() => connections.filter((c) => c.status === "pending" && c.direction === "received"), [connections]);
  const sent = useMemo(
    () => connections.filter((c) => c.status === "pending" && c.direction === "sent"),
    [connections]
  );
  const activeAll = useMemo(() => connections.filter((c) => c.status === "connected"), [connections]);
  // Batch del fondo: lista propia (dueño y miembros leen), filtro en la URL (?cohort=) y gestión de la lista.
  const fundCohorts = useFundCohortsQuery(isFundSide && !!fund_id);
  const { selected: cohortSelected, setSelected: setCohortSelected } = useCohortParam(fundCohorts.data ?? [], fundCohorts.isSuccess);
  const [cohortsOpen, setCohortsOpen] = useState(false);
  const [expandedFundId, setExpandedFundId] = useState<string | null>(null);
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
  // Invitar startups nuevas (solo el dueño del fondo): primario del vacío mientras el servidor no las reporte apagadas ni bloqueadas.
  const inviteGate = useFundInviteGate(isFundSide && !!is_owner);
  const canInvite = isFundSide && !!is_owner && !inviteGate.loading && inviteGate.cause === null;
  const [inviteOpen, setInviteOpen] = useState(false);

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

  // Perfil del fondo (F.2): enlace profundo `?panel=fund-<id del fondo>`.
  const [searchParams, setSearchParams] = useSearchParams();
  // /conexiones?invite_startup=1 (botón "Invitar startup" del Overview del fondo): abre el diálogo una vez y limpia el parámetro.
  useEffect(() => {
    if (searchParams.get("invite_startup") !== "1" || inviteGate.loading || loadingConnections) return;
    if (canInvite) setInviteOpen(true);
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.delete("invite_startup");
        return p;
      },
      { replace: true },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, inviteGate.loading, loadingConnections, canInvite]);
  useSectionAnchor(CONNECTION_BLOCKS, !loadingConnections);
  const panelParam = searchParams.get("panel");
  const openFundId = !isFundSide && panelParam?.startsWith("fund-") ? panelParam.slice("fund-".length) : null;
  const openFundConnection = openFundId ? active.find((c) => c.counterpart_id === openFundId) ?? null : null;
  const setFundPanel = (fundId: string | null) =>
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (fundId) p.set("panel", `fund-${fundId}`);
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
    // El enlace profundo despliega el perfil bajo la fila, igual que el botón.
    if (openFundConnection) {
      setExpandedFundId(openFundConnection.counterpart_id);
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
  const decidingRef = useRef(false); // guarda síncrona: busyId llega tarde y un doble clic mandaría dos decisiones
  const decide = async (connection_id: string, decision: "approve" | "reject" | "cancel" | "disconnect", successMsg: string) => {
    if (decidingRef.current) return;
    decidingRef.current = true;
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
      decidingRef.current = false;
      setBusyId(null);
    }
  };

  const [disconnectTarget, setDisconnectTarget] = useState<Connection | null>(null);
  // El diálogo conserva el nombre mientras se cierra (disconnectTarget ya es null en la animación de salida).
  const disconnectName = useRef("");
  if (disconnectTarget) disconnectName.current = disconnectTarget.counterpart_name;
  // Error de red o 5xx: el diálogo sigue abierto con este aviso y la confirmación pasa a "Reintentar".
  const [disconnectFailed, setDisconnectFailed] = useState(false);
  // A 390 px el aviso queda bajo el borde del cuerpo con scroll: se lleva a la vista al aparecer.
  const disconnectErrorRef = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => {
    if (disconnectFailed) disconnectErrorRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [disconnectFailed]);
  const closeDisconnect = () => {
    setDisconnectTarget(null);
    setDisconnectFailed(false);
  };
  const [approveTarget, setApproveTarget] = useState<Connection | null>(null);
  // Solo si la lectura cargó bien y hay datos de esta conexión; si falla o carga, el diálogo no la espera ni la muestra.
  const disconnectSharedNames = sharesReady && disconnectTarget ? reportNamesByConnection[disconnectTarget.connection_id] ?? [] : [];

  const disconnect = async (target: Connection) => {
    if (decidingRef.current) return;
    decidingRef.current = true;
    setBusyId(target.connection_id);
    setDisconnectFailed(false);
    try {
      const res = await fetch(DECIDE_CONNECTION_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connection_id: target.connection_id, decision: "disconnect" }),
      });
      if (res.ok) {
        toast.success(`Te desconectaste de ${target.counterpart_name}`);
        closeDisconnect();
        loadConnections();
        // Lo que depende de la conexión (cupo y plan, vistas del portfolio) se vuelve a pedir.
        void queryClient.invalidateQueries({ queryKey: ["my-plan"] });
        void queryClient.invalidateQueries({ queryKey: ["portfolio-metrics-dashboard"] });
        void queryClient.invalidateQueries({ queryKey: ["portfolio-tasks"] });
        void queryClient.invalidateQueries({ queryKey: ["financial-report-shares"] });
        return;
      }
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (res.status === 403) {
        closeDisconnect();
        toast.error("Solo quien administra la cuenta puede desconectar");
        return;
      }
      const failure = await readConnectionFailure(res);
      // Solo el mensaje exacto del servidor significa "ya no estaba activa"; cualquier otro 400 es un error común.
      // El 409 connection_state_changed es la misma situación (otra pestaña o la otra parte actuó antes).
      if ((res.status === 400 && failure.message === "Esta conexión no está activa") || failure.code === "connection_state_changed") {
        closeDisconnect();
        toast.info("Esta conexión ya no estaba activa");
        loadConnections();
        return;
      }
      setDisconnectFailed(true);
    } catch {
      setDisconnectFailed(true);
    } finally {
      decidingRef.current = false;
      setBusyId(null);
    }
  };

  // Solicitar conexión
  const [browseOpen, setBrowseOpen] = useState(false);
  const [orgSearch, setOrgSearch] = useState("");
  const [targets, setTargets] = useState<ConnectionTarget[]>([]);
  const [loadingTargets, setLoadingTargets] = useState(false);
  const [targetsError, setTargetsError] = useState(false);
  const [targetsStatus, setTargetsStatus] = useState<number | null>(null);
  const [applyingTo, setApplyingTo] = useState<ConnectionTarget | null>(null);
  // El título conserva el nombre mientras el diálogo se cierra (applyingTo ya es null en la animación de salida).
  const applyingName = useRef("");
  if (applyingTo) applyingName.current = applyingTo.name;
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!browseOpen) return;
    setLoadingTargets(true);
    setTargetsError(false);
    setTargetsStatus(null);
    (async () => {
      try {
        const res = await fetch(LIST_CONNECTION_TARGETS_URL, { credentials: "include" });
        if (!res.ok) {
          if (res.status === 401) {
            redirectToLogin();
            return;
          }
          setTargets([]);
          setTargetsStatus(res.status);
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

  // INV-14: la búsqueda no distingue tildes ni mayúsculas ("agil" encuentra "Ágil" y al revés).
  const foldSearch = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  // Orden de la lista: disponibles, Pendiente y Conectado (estable: dentro de cada grupo queda el orden del servidor).
  const filteredTargets = useMemo(() => {
    const q = foldSearch(orgSearch.trim());
    const rank = (id: string) => {
      const st = relatedStatus.get(id);
      return st === "connected" ? 2 : st === "pending" ? 1 : 0;
    };
    const matching = q ? targets.filter((t) => foldSearch(t.name).includes(q)) : targets;
    return matching
      .map((t, i) => ({ t, i }))
      .sort((a, b) => rank(a.t.id) - rank(b.t.id) || a.i - b.i)
      .map(({ t }) => t);
  }, [targets, orgSearch, relatedStatus]);

  const submittingRef = useRef(false);
  const submitRequest = async () => {
    if (!applyingTo || submittingRef.current) return;
    submittingRef.current = true;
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
      toast.success(`Solicitud enviada a ${applyingTo.name}`);
      setApplyingTo(null);
      setMessage("");
      setBrowseOpen(false);
      loadConnections();
    } catch {
      toast.error("No se pudo enviar la solicitud");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // Tarjeta de una solicitud recibida (función de render, sin hooks: la usan la cola de enlaces y las solicitudes de siempre).
  const renderReceived = (c: Connection) => (
    <Card key={c.connection_id}>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <CounterpartAvatar logoUrl={c.counterpart_logo_url} icon={CounterpartIcon} />
          <div className="min-w-0">
            <div className="text-md font-medium truncate">{c.counterpart_name}</div>
            <CounterpartLinks connection={c} />
            {c.message && <p className="text-base text-text-secondary mt-1 line-clamp-2">{c.message}</p>}
            <div className={`mt-1 ${META}`}>
              {c.requested_by_name} · {new Date(c.created_at).toLocaleDateString("es-AR")}
            </div>
          </div>
        </div>
        {is_owner && (
          <div className="flex flex-wrap items-center gap-3 sm:shrink-0">
            <Button
              size="sm"
              variant="ghost"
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
    </Card>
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
        <div className="page-container">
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
  const noConnectionsYet = !firstLoad && !connectionsFailed && activeAll.length === 0 && received.length === 0 && sent.length === 0;
  // Lado fondo: mientras no se sabe si hay cupo o si las invitaciones están encendidas no se muestran botones que luego cambien.
  const fundCtaPending = isFundSide && (firstLoad || gate.loading || inviteGate.loading);
  const openInvite = () => setInviteOpen(true);
  // Causa por la que no se puede invitar; la de "sin plan" ya se lee en el aviso de cupo y no se repite.
  const inviteCause =
    isFundSide && is_owner && inviteGate.cause && !((inviteGate.cause === "plan_missing" || inviteGate.cause === "plan_expired") && noSlotsCause) ? FUND_INVITE_CAUSE_TEXT[inviteGate.cause] : null;

  return (
    <AppLayout>
      <div className="page-container space-y-8">
        <PageHeader
          size="compact"
          title="Conexiones"
          subtitle={`Conexiones institucionales con ${counterpartWords.noun}s.`}
          wrapActions={isFundSide}
          action={
            // Sin conexiones ni solicitudes los botones viven en el vacío de abajo: no se repiten en la cabecera.
            is_owner && !noConnectionsYet && !fundCtaPending && (
              <>
                {canInvite && (
                  <Button variant="primary" icon={<Mail aria-hidden="true" />} onClick={openInvite}>
                    Invitar startups
                  </Button>
                )}
                <Button
                  variant={canInvite || (isFundSide && noSlotsCause) ? "secondary" : "primary"}
                  icon={isFundSide ? <Search aria-hidden="true" /> : <Plus aria-hidden="true" />}
                  onClick={() => setBrowseOpen(true)}
                  // Con la lista en error no se sabe si hay tope o una conexión duplicada: no se ofrece solicitar hasta poder leerla.
                  disabled={!!noSlotsCause || connectionsFailed}
                  aria-describedby={noSlotsCause ? "no-slots-cause" : undefined}
                >
                  {isFundSide ? "Buscar en CloudValley" : "Solicitar conexión"}
                </Button>
              </>
            )
          }
        />

        {isFundSide && (
          // Sin plan o con el plan vencido no hay lugares que explicar: la causa ya se lee en el aviso de abajo.
          (!is_owner || (noSlotsCause !== FUND_PLAN_MISSING_CAUSE && noSlotsCause !== FUND_PLAN_EXPIRED_CAUSE)) && <p className="text-base text-text-secondary">{is_owner ? SLOTS_HELP : INVITE_MEMBER_NOTE}</p>
        )}

        {noSlotsCause && (
          <p id="no-slots-cause" role="status" className={NOTICE}>
            {withContactLink(fundCauseNotice(noSlotsCause, { isOwner: !!is_owner, hasConnections: activeAll.length > 0, until: gate.until }))}
            {/* Solo con el cupo lleno tiene sentido esperar lugares: con plan faltante o vencido la causa es otra. */}
            {noSlotsCause !== FUND_PLAN_MISSING_CAUSE && noSlotsCause !== FUND_PLAN_EXPIRED_CAUSE && " Las solicitudes recibidas quedan pendientes hasta que haya lugares disponibles."}
          </p>
        )}
        {inviteCause && (
          <p role="status" className={NOTICE}>
            {inviteCause}
          </p>
        )}

        {firstLoad ? (
          <LoadingState />
        ) : connectionsFailed ? (
          <LoadError what="las conexiones" status={connectionsStatus} onRetry={() => void loadConnections()} forbiddenHint="Pide acceso al dueño de tu organización." />
        ) : (
          <>
            {received.length > 0 && (
              <AnchorBlock id="requests" label="Solicitudes recibidas">
{(copyLink) => (
              <section>
                <div className="flex items-center justify-between gap-2 mb-3">
<h3 className={SECTION_TITLE}>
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
              <AnchorBlock id="sent" label="Solicitudes enviadas">
{(copyLink) => (
              <section>
                <div className="flex items-center justify-between gap-2 mb-3">
<h3 className={SECTION_TITLE}>
                  Solicitudes enviadas ({sent.length})
</h3>
{copyLink}
</div>
                <div className="space-y-2">
                  {sent.map((c) => (
                    <Card key={c.connection_id}>
                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                        <div className="flex items-start gap-3 min-w-0">
                          <CounterpartAvatar logoUrl={c.counterpart_logo_url} icon={CounterpartIcon} />
                          <div className="min-w-0">
                            <div className="text-md font-medium truncate">{c.counterpart_name}</div>
                            <CounterpartLinks connection={c} />
                            <div className={`mt-1 flex items-start gap-1 ${META}`}>
                              <Clock size={12} strokeWidth={1.5} className="shrink-0 mt-1" aria-hidden="true" />
                              <span>
                                {isFundSide ? "Pendiente de aprobación de la startup" : STARTUP_PENDING_APPROVAL} · {new Date(c.created_at).toLocaleDateString("es-AR")}
                              </span>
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
                    </Card>
                  ))}
                </div>
              </section>
)}
              </AnchorBlock>
            )}

            <AnchorBlock id="active" label="Conexiones activas">
{(copyLink) => (
            <section>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
<h3 className={SECTION_TITLE}>
                  Conexiones activas {active.length > 0 && `(${active.length})`}
                </h3>
{copyLink}
</div>
                {isFundSide && (activeAll.length > 0 || (fundCohorts.data?.length ?? 0) > 0) && (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    {activeAll.length > 0 && <CohortFilterSelect cohorts={fundCohorts.data ?? []} value={cohortSelected} onChange={setCohortSelected} />}
                    <Button size="sm" icon={<Tags aria-hidden="true" />} onClick={() => setCohortsOpen(true)}>
                      {is_owner ? "Administrar batches" : "Ver batches"}
                    </Button>
                  </div>
                )}
              </div>
              {isFundSide && fundCohorts.isError && (
                <LoadError what="el filtro por batch" status={errorStatus(fundCohorts.error)} onRetry={() => void fundCohorts.refetch()} forbiddenHint="Si crees que es un error, pide acceso al dueño de tu fondo." className="mb-3 p-4" />
              )}
              {!isFundSide && sharesQuery.isError && sharesStatus !== 401 && (
                <LoadError what="los reportes compartidos" status={sharesStatus} onRetry={() => void sharesQuery.refetch()} forbiddenHint="Pide acceso al dueño de tu organización." className="mb-3 p-4" />
              )}
              {active.length === 0 && activeAll.length > 0 ? (
                <Card>
                  <CardMessage tone="empty" retryLabel="Ver todos los batches" onRetry={() => setCohortSelected(undefined)}>
                    Ninguna conexión activa tiene este batch.
                  </CardMessage>
                </Card>
              ) : active.length === 0 ? (
                <EmptyState
                  icon={CounterpartIcon}
                  title={
                    noConnectionsYet
                      ? isFundSide
                        ? "Aquí verás las startups conectadas con tu fondo."
                        : "Aquí verás los fondos conectados con tu startup."
                      : "Todavía no hay conexiones activas."
                  }
                  description={
                    !noConnectionsYet
                      ? "Aparecerán aquí cuando se aprueben las solicitudes pendientes."
                      : !is_owner
                        // Del lado fondo la nota de arriba ya dice que solo el dueño invita: aquí solo se dice qué se verá.
                        ? isFundSide
                          ? "Cuando una startup se conecte con tu fondo, la verás aquí."
                          : "Solo el dueño de tu startup puede solicitar conexiones."
                        : noSlotsCause
                          // Plan faltante o vencido: la causa ya se lee en el aviso de arriba y no se repite aquí.
                          ? noSlotsCause === FUND_PLAN_MISSING_CAUSE || noSlotsCause === FUND_PLAN_EXPIRED_CAUSE
                            ? "Cuando una startup se conecte, verás lo que comparta contigo."
                            : canInvite
                              ? "Podrás conectar startups cuando haya lugares disponibles. Mientras tanto, puedes invitar startups nuevas por correo."
                              : "Podrás conectar startups cuando haya lugares disponibles."
                          : isFundSide
                            ? canInvite
                              ? "Cuando una startup se conecte, verás lo que comparta contigo. Invita a tus startups por correo para empezar."
                              : "Cuando una startup se conecte, verás lo que comparta contigo. Busca una startup que ya esté en CloudValley para empezar."
                            : "Conectarte con un fondo le permite ver los reportes y documentos que compartas con él. Solicita la primera conexión."
                  }
                  action={
                    // Con solicitudes en pantalla los botones ya están en la cabecera: no se repiten aquí.
                    !is_owner || !noConnectionsYet || fundCtaPending
                      ? undefined
                      : canInvite
                        ? { label: "Invitar startups", onClick: openInvite }
                        : noSlotsCause
                          ? undefined
                          : { label: isFundSide ? "Buscar en CloudValley" : "Solicitar conexión", onClick: () => setBrowseOpen(true) }
                  }
                  secondaryAction={
                    canInvite && noConnectionsYet && !fundCtaPending && !noSlotsCause ? { label: "Buscar en CloudValley", onClick: () => setBrowseOpen(true) } : undefined
                  }
                  className="p-8"
                />
              ) : isFundSide ? (
                <DataTable
                  columns={[
                    {
                      header: "Startup",
                      cellClassName: "align-middle",
                      cell: (c: Connection) => (
                        <div className="flex items-center gap-3 min-w-field-lg">
                          <CounterpartAvatar logoUrl={c.counterpart_logo_url} icon={CounterpartIcon} />
                          <div className="min-w-0 flex-1 flex items-center gap-3">
                            {/* Una sola línea: el nombre se corta con "…" (menos ancho en pantallas chicas) y los enlaces no bajan de línea. */}
                            <ActionLink asChild className="min-w-0 max-w-field-md font-medium sm:max-w-surface-sm">
                              <Link to={`/companies/${c.counterpart_id}`} state={originState(location)}>
                                <span className="truncate" title={c.counterpart_name}>{c.counterpart_name}</span>
                              </Link>
                            </ActionLink>
                            <CounterpartLinks connection={c} inline />
                          </div>
                        </div>
                      ),
                    },
                    {
                      header: "Desde",
                      cellClassName: "align-middle whitespace-nowrap",
                      cell: (c: Connection) => (
                        <span className="text-text-secondary">{c.responded_at ? new Date(c.responded_at).toLocaleDateString("es-AR") : "Sin dato"}</span>
                      ),
                    },
                    {
                      header: "Batch",
                      cellClassName: "align-middle",
                      cell: (c: Connection) => (
                        <ConnectionCohort inTable connection={c} isFundSide isOwner={!!is_owner} fundCohorts={fundCohorts.data} onChanged={() => { loadConnections(); void fundCohorts.refetch(); }} onManage={() => setCohortsOpen(true)} />
                      ),
                    },
                    {
                      header: "Acciones",
                      align: "right",
                      cellClassName: "align-middle whitespace-nowrap",
                      cell: (c: Connection) => (
                        <div className="flex items-center justify-end gap-2">
                          <Button size="sm" asChild>
                            <Link to={`/companies/${c.counterpart_id}`} state={originState(location)} aria-label={`Ver la ficha de ${c.counterpart_name}`}>
                              Ver ficha
                            </Link>
                          </Button>
                          {is_owner && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <IconButton size="sm" variant="ghost" label={`Más acciones de ${c.counterpart_name}`} icon={<MoreVertical aria-hidden="true" />} />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => setDisconnectTarget(c)}>Desconectar</DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </div>
                      ),
                    },
                  ]}
                  rows={active}
                  rowKey={(c) => c.connection_id}
                  emptyLabel="Sin conexiones activas"
                />
              ) : (
                <div className="space-y-2">
                  {active.map((c) => (
                    <Card key={c.connection_id}>
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        <CounterpartAvatar logoUrl={c.counterpart_logo_url} icon={CounterpartIcon} />
                        <div className="min-w-0">
                          <div className="text-md font-medium truncate" title={c.counterpart_name}>{c.counterpart_name}</div>
                          <CounterpartLinks connection={c} />
                          <div className={`mt-1 flex items-center gap-2 flex-wrap ${META}`}>
                            <Badge variant="success">Conectado</Badge>
                            {c.responded_at && <span>{new Date(c.responded_at).toLocaleDateString("es-AR")}</span>}
                          </div>
                          <ConnectionCohort connection={c} isFundSide={false} isOwner={!!is_owner} fundCohorts={fundCohorts.data} onChanged={loadConnections} onManage={() => setCohortsOpen(true)} />
                          {is_owner && sharesReady && (
                            <div className={`mt-2 flex items-center gap-1 ${META}`}>
                              <Share2 className={`shrink-0 ${styles.icon}`} aria-hidden="true" />
                              <span className="min-w-0">
                                {reportNamesByConnection[c.connection_id]?.length
                                  ? `Reportes compartidos: ${reportNamesByConnection[c.connection_id].join(", ")}`
                                  : "Ningún reporte compartido con este fondo"}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                        <Button
                          size="sm"
                          aria-expanded={expandedFundId === c.counterpart_id}
                          aria-label={`${expandedFundId === c.counterpart_id ? "Ocultar" : "Ver"} el perfil de ${c.counterpart_name}`}
                          onClick={() => setExpandedFundId((cur) => (cur === c.counterpart_id ? null : c.counterpart_id))}
                        >
                          {expandedFundId === c.counterpart_id ? "Ocultar perfil" : "Ver perfil"}
                        </Button>
                        {is_owner && (
                          <Button size="sm" variant="danger" aria-label={`Desconectar a ${c.counterpart_name}`} onClick={() => setDisconnectTarget(c)}>
                            Desconectar
                          </Button>
                        )}
                      </div>
                    </div>
                    {expandedFundId === c.counterpart_id && (
                      <FundProfileInline
                        fundId={c.counterpart_id}
                        tasks={roadmap.loading ? null : tasksByFund.get(c.counterpart_id) ?? { requested: 0, pending: 0, done: 0 }}
                        tasksFailed={roadmap.error}
                      />
                    )}
                    </Card>
                  ))}
                </div>
              )}
            </section>
)}
              </AnchorBlock>

            {isFundSide && (
              <FundInvitationsSection
                isOwner={!!is_owner}
                open={inviteOpen}
                onOpenChange={setInviteOpen}
                hideWhenEmpty={noConnectionsYet}
              />
            )}

            {isFundSide && (
              <AnchorBlock id="seats" label="Cobertura Premium" className="empty:hidden">
                {(copyLink) => <FundSeatsSection isOwner={!!is_owner} headerAction={copyLink} />}
              </AnchorBlock>
            )}

            {history.length > 0 && (
              <AnchorBlock id="history" label="Historial de conexiones">
{(copyLink) => (
              <Collapsible asChild>
                <section>
                  <div className="flex items-center justify-between gap-2">
<CollapsibleTrigger asChild>
                    <Button variant="ghost" className="group" icon={<ChevronDown className="group-data-[state=open]:rotate-180" aria-hidden="true" />}>
                      Historial de conexiones ({history.length})
                    </Button>
                  </CollapsibleTrigger>
{copyLink}
</div>
                  <CollapsibleContent>
                    <Card className="mt-2">
                      <CardRows aria-label="Historial de conexiones">
                        {history.map((c) => (
                          <CardRow key={c.connection_id} className="flex-wrap justify-between">
                            <span className="font-medium truncate min-w-0">{c.counterpart_name}</span>
                            <span className={META}>
                              {HISTORY_STATUS_LABEL[c.status]} · {new Date(c.responded_at ?? c.created_at).toLocaleDateString("es-AR")}
                            </span>
                          </CardRow>
                        ))}
                      </CardRows>
                    </Card>
                  </CollapsibleContent>
                </section>
              </Collapsible>
)}
              </AnchorBlock>
            )}
          </>
        )}
      </div>


      {isFundSide && <FundCohortsDialog open={cohortsOpen} onOpenChange={(o) => { setCohortsOpen(o); if (!o) loadConnections(); }} isOwner={!!is_owner} />}

      <FormDialog
        size="regular"
        open={browseOpen}
        onOpenChange={(o) => {
          setBrowseOpen(o);
          if (!o) setOrgSearch("");
        }}
        title={isFundSide ? "Buscar en CloudValley" : "Solicitar conexión"}
        footer={
          <Button onClick={() => setBrowseOpen(false)}>
            Cerrar
          </Button>
        }
      >
        {/* El margen interno evita que el anillo de foco se recorte en el cuerpo con scroll del diálogo. */}
        <div className="space-y-3 p-1">
        {isFundSide && noSlotsCause && (
          <p id="browse-no-slots-cause" role="status" className={NOTICE}>
            {withContactLink(fundCauseNotice(noSlotsCause, { isOwner: !!is_owner, hasConnections: activeAll.length > 0, until: gate.until }))}
          </p>
        )}
        <SearchField label={`Buscar ${counterpartWords.noun}`} value={orgSearch} onChange={(e) => setOrgSearch(e.target.value)} />
        <div className="divide-y divide-border border border-border rounded-btn">
          {loadingTargets ? (
            <div className="p-4">
              <LoadingState />
            </div>
          ) : targetsError ? (
            <div className="p-4 flex items-start gap-2 text-base text-danger" role="alert">
              <AlertCircle size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
              <span>
                {targetsStatus === 403 ? (
                  <>
                    Tu usuario no tiene permiso para ver la lista de {counterpartWords.noun}s. Si crees que es un error, pide acceso al
                    dueño de tu organización.
                  </>
                ) : (
                  <>
                    No pudimos cargar la lista de {counterpartWords.noun}s. Es un problema temporal de la plataforma, no
                    tuyo. Contacta a <BrandName /> si se repite.
                  </>
                )}
              </span>
            </div>
          ) : filteredTargets.length === 0 ? (
            <div className="p-4 text-base text-text-secondary text-center">
              {orgSearch.trim() ? (
                isFundSide ? (
                  <div className="space-y-3">
                    <p>
                      No encontramos «{orgSearch.trim()}» en CloudValley. Si la startup ya usa CloudValley, búscala por otro nombre.{" "}
                      {is_owner
                        ? canInvite
                          ? "Si todavía no está, invítala por correo."
                          : "Si todavía no está, no puedes invitarla por ahora."
                        : "Si todavía no está, pídele a la persona dueña de tu fondo que la invite por correo."}
                    </p>
                    {is_owner && !canInvite && inviteGate.cause && <p>{withContactLink(FUND_INVITE_CAUSE_TEXT[inviteGate.cause])}</p>}
                    {canInvite && (
                      <Button
                        variant="secondary"
                        icon={<Mail aria-hidden="true" />}
                        onClick={() => {
                          setBrowseOpen(false);
                          setOrgSearch("");
                          openInvite();
                        }}
                      >
                        Invitar startups
                      </Button>
                    )}
                  </div>
                ) : (
                  withContactLink(
                    `No encontramos un fondo llamado «${orgSearch.trim()}». Prueba con otro nombre o pídele al fondo que te busque en CloudValley y te envíe la solicitud. Si el fondo todavía no está en CloudValley, escribe a team@cloudvalley.vc.`,
                  )
                )
              ) : (
                `Todavía no hay ${counterpartWords.noun}s disponibles para solicitar conexión.`
              )}
            </div>
          ) : (
            filteredTargets.map((t) => {
              const status = relatedStatus.get(t.id);
              return (
                <div key={t.id} className="flex items-center justify-between gap-3 px-3 py-3">
                  <span className="text-base truncate">{t.name}</span>
                  {status === "connected" ? (
                    <Badge variant="success" className="shrink-0">Conectado</Badge>
                  ) : status === "pending" ? (
                    <Badge icon={<Clock aria-hidden="true" />} className="shrink-0">Pendiente</Badge>
                  ) : (
                    <Button
                      size="sm"
                      className="shrink-0"
                      disabled={!!noSlotsCause}
                      aria-describedby={isFundSide && noSlotsCause ? "browse-no-slots-cause" : undefined}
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
        </div>
      </FormDialog>

      <FormDialog
        size="narrow"
        busy={submitting}
        open={!!applyingTo}
        onOpenChange={(o) => !o && setApplyingTo(null)}
        title={`Solicitar conexión con ${applyingName.current}`}
        description="Avisaremos por correo a los dueños de la organización. Si aprueban, la conexión queda activa."
        footer={
          <>
            <Button variant="ghost" onClick={() => setApplyingTo(null)}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={() => void submitRequest()} disabled={submitting}>
              {submitting ? "Enviando…" : "Enviar solicitud"}
            </Button>
          </>
        }
      >
        <div>
          <TextAreaField label="Mensaje (opcional)" value={message} onChange={(e) => setMessage(e.target.value)} rows={4} />
        </div>
      </FormDialog>

      <ConfirmationDialog
        open={!!approveTarget}
        onOpenChange={(open) => !open && setApproveTarget(null)}
        title="Aprobar conexión"
        description={
          isFundSide ? (
            <>
              Al aprobar, vas a ver lo que{" "}
              <span className="text-text font-medium">{approveTarget?.counterpart_name}</span> publique y te comparta:
              sus reportes compartidos, los documentos del Data Room que te comparta y el valor de las métricas que vincule
              a los requisitos de tu fondo. Puedes desconectarla cuando quieras.
            </>
          ) : (
            <>
              Al aprobar,{" "}
              <span className="text-text font-medium">{approveTarget?.counterpart_name}</span> verá los reportes y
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

      <ConfirmationDialog
        open={!!disconnectTarget}
        onOpenChange={(open) => !open && closeDisconnect()}
        title={`Desconectar a ${disconnectName.current}`}
        description="Revisa qué cambia antes de confirmar."
        confirmLabel={disconnectFailed ? "Reintentar" : "Desconectar"}
        variant="destructive"
        busy={busyId === disconnectTarget?.connection_id}
        busyLabel="Desconectando…"
        onConfirm={() => disconnectTarget && void disconnect(disconnectTarget)}
      >
        <ul className="list-disc space-y-2 pl-5 text-base">
          {isFundSide ? (
            <>
              <li>Dejas de ver lo que {disconnectName.current} te compartió: reportes, documentos y métricas. Lo que ya descargaste no se borra.</li>
              <li>Si le asignaste cobertura Premium, termina y tendrás que asignarla de nuevo si se vuelven a conectar.</li>
              <li>Se libera ese lugar en tu cupo de conexiones.</li>
            </>
          ) : (
            <>
              <li>Tus datos no se borran.</li>
              <li>
                {disconnectName.current} deja de ver lo que le compartiste: reportes, documentos y métricas. Lo que ya descargó no se puede borrar.
              </li>
              {disconnectSharedNames.length > 0 && <li>Reportes que le compartes hoy: {disconnectSharedNames.join(", ")}.</li>}
              <li>Si esta conexión te daba el plan Premium, termina y no vuelve sola si se reconectan.</li>
            </>
          )}
        </ul>
        <p className="mt-3">
          {isFundSide
            ? `Para volver a conectarse, uno de los dos puede enviar una solicitud nueva y ${disconnectName.current} tendrá que compartir de nuevo.`
            : "Para volver a conectarse, uno de los dos puede enviar una solicitud nueva y tendrás que compartir de nuevo."}
        </p>
        {disconnectFailed && (
          <p ref={disconnectErrorRef} role="alert" className="mt-3 flex items-start gap-2 text-danger">
            <AlertCircle className={`shrink-0 mt-1 ${styles.icon}`} aria-hidden="true" />
            <span>No pudimos desconectar a {disconnectName.current}. Inténtalo de nuevo.</span>
          </p>
        )}
      </ConfirmationDialog>
    </AppLayout>
  );
}
