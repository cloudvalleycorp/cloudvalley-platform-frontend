import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AlertCircle } from "lucide-react";
import { ActionLink, Badge, Button, CardRow, CardRows } from "@/components/ds";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { AnchorBlock } from "@/components/AnchorBlock";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { SectionCard } from "@/components/SectionCard";
import { SkeletonSection } from "@/components/SkeletonSection";
import { useAuth } from "@/contexts/AuthContext";
import { useMcpConnections, useRevokeConnection, useSetOwnersOnly } from "@/hooks/useMemoria";
import { fetchConnections, loginUrlFor, memoriaErrorKind, type McpConnection, type McpConnectionsList, type McpPublicClient, type MemoriaErrorKind } from "@/lib/memoria";
import { daysUntil, formatMemoryDate, formatMemoryDateTime, formatRelativeDay, safeText } from "@/lib/memoriaFormat";
import { entidadDe, markThirdParty, memoriaText } from "@/lib/memoriaText";
import { planContactMailto } from "@/lib/plans";
import { Marked } from "./Marked";
import { pauseCause, type PauseCause } from "./memoryLogic";
import { ReauthPanel } from "./ReauthPanel";
import styles from "./memory.module.css";

// Bloque "Conexiones de IA" de Configuración (docs/flows/memoria.md v9, sección 3.8). Solo presentación: los permisos son del servidor.
// Nada se da por hecho antes de la respuesta: tras cada escritura los hooks vuelven a leer el estado real.

const PH_NO_CAPTURE = "ph-no-capture";
const ROUTE = "/settings/conexiones-ia";

/** Nombre declarado por la IA, listo para una frase del catálogo: texto plano, marcado para <bdi>. Vacío si no declaró nombre. */
const markedName = (v: unknown): string => {
  const s = safeText(v);
  return s.trim() ? markThirdParty(s) : "";
};

/** Solo una dirección https, sin credenciales y sin caracteres de control. Nunca se arma ni se corrige en el cliente. */
function httpsOrNull(v: unknown): string | null {
  if (typeof v !== "string" || v !== v.trim() || safeText(v) !== v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.username && !u.password ? v : null;
  } catch {
    return null;
  }
}

type Reauth = "switch" | null;

export function AiConnectionsSection({ requested = false, onReadyChange }: { requested?: boolean; onReadyChange?: (ready: boolean) => void }) {
  const { role, company_id, fund_id, company_name, fund_name, is_owner } = useAuth();
  const navigate = useNavigate();
  const applicable = (role === "user" && !!company_id) || (role === "investor" && !!fund_id);
  const entidad = entidadDe(role);
  const orgName = (role === "investor" ? fund_name : company_name)?.trim() || `tu ${entidad}`;
  const isOwner = is_owner === true;

  const conns = useMcpConnections(applicable);
  const revokeM = useRevokeConnection();
  const ownersM = useSetOwnersOnly();

  const [target, setTarget] = useState<McpConnection | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);
  const [switchBusy, setSwitchBusy] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [switchNote, setSwitchNote] = useState<string | null>(null);
  const [confirmOwners, setConfirmOwners] = useState(false);
  const [reauth, setReauth] = useState<Reauth>(null);
  const listRef = useRef<HTMLElement>(null);

  // ---- Qué se ve ----
  const data = conns.data;
  const list = data?.connections ?? [];
  let view: "hidden" | "login" | "loading" | "error" | "ready";
  if (!applicable) view = "hidden";
  else if (conns.isError) {
    const kind = memoriaErrorKind(conns.error);
    view = kind === "login" ? "login" : kind === "not_allowed" || kind === "role_not_allowed" ? "hidden" : requested ? "error" : "hidden";
  } else if (conns.isLoading || !data) view = "loading";
  else view = requested || list.length > 0 || (data.org_habilitada === true && data.interruptor !== false) ? "ready" : "hidden";

  // Lo que avisa al foco por ruta: el bloque está visible y con su id en el DOM.
  const shown = view === "ready" || view === "error";
  useEffect(() => {
    onReadyChange?.(shown);
    return () => onReadyChange?.(false);
  }, [shown, onReadyChange]);

  if (view === "hidden") return null;
  if (view === "login") return <Navigate to={loginUrlFor(ROUTE)} replace />;
  if (view === "loading") return <SkeletonSection rows={3} columns={2} label="Cargando las conexiones de IA" />;

  if (view === "error") {
    return (
      <AnchorBlock id="conexiones-ia" label={memoriaText.ai_connections_title} className={PH_NO_CAPTURE}>
        {(copyLink) => (
          <SectionCard title={memoriaText.ai_connections_title} action={copyLink}>
            <p role="alert" className="flex items-start gap-2 text-base text-danger">
              <AlertCircle className={`${styles.icon} mt-1`} aria-hidden="true" />
              <span>{memoriaText.ai_connections_load_error}</span>
            </p>
            <div className="mt-3">
              <Button size="sm" variant="ghost" onClick={() => void conns.refetch()}>
                {memoriaText.retry}
              </Button>
            </div>
          </SectionCard>
        )}
      </AnchorBlock>
    );
  }

  // ---- Estado listo ----
  const d = data as McpConnectionsList;
  const direccion = httpsOrNull(d.direccion);
  const shownClients = (Array.isArray(d.clientes) ? d.clientes : []).map(clientView).filter((c): c is ClientView => c !== null);

  const cause = pauseCause(d, role, isOwner);
  const goLogin = () => navigate(loginUrlFor(ROUTE));

  const copyAddress = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(memoriaText.ai_connect_copied);
    } catch {
      toast.error(memoriaText.ai_connect_copy_error);
    }
  };

  const closeDisconnect = () => {
    setTarget(null);
    setDisconnectError(null);
  };

  const disconnect = async () => {
    if (!target || disconnecting) return;
    const id = target.id;
    setDisconnecting(true);
    setDisconnectError(null);
    try {
      await revokeM.mutateAsync(id);
      toast.success(memoriaText.ai_disconnected);
      closeDisconnect();
    } catch (e) {
      const kind = memoriaErrorKind(e);
      if (kind === "login") return goLogin();
      if (kind === "connection_not_available") {
        // No significa "ya estaba desconectada": se decide por la lista (sección 3.8).
        const fresh = await fetchConnections().catch(() => null);
        if (fresh && !fresh.connections.some((c) => c.id === id)) {
          toast.success(memoriaText.ai_not_in_list);
          closeDisconnect();
          return;
        }
      }
      setDisconnectError(memoriaText.ai_disconnect_error);
    } finally {
      setDisconnecting(false);
    }
  };

  const saveOwnersOnly = async (valor: boolean) => {
    if (switchBusy) return;
    setSwitchBusy(true);
    setSwitchError(null);
    setSwitchNote(null);
    try {
      // Antes de enviar se vuelve a leer el valor vigente: si ya vale lo elegido, no se escribe nada.
      const fresh = await fetchConnections();
      if (fresh.solo_duenos === valor) {
        await conns.refetch();
        setSwitchNote(memoriaText.ai_who_can_connect_already);
        return;
      }
      setReauth((r) => (r === "switch" ? null : r));
      await ownersM.mutateAsync(valor);
      toast.success(memoriaText.ai_who_can_connect_saved);
    } catch (e) {
      const kind: MemoriaErrorKind = memoriaErrorKind(e);
      if (kind === "login") return goLogin();
      if (kind === "reauth_required") return setReauth("switch");
      setSwitchError(kind === "rate_limited" ? memoriaText.rate_limited : memoriaText.ai_who_can_connect_error);
    } finally {
      setSwitchBusy(false);
      setConfirmOwners(false);
    }
  };

  const onChoose = (next: string) => {
    if (switchBusy) return;
    if (next === "owners" && d.solo_duenos !== true) setConfirmOwners(true);
    else if (next === "all" && d.solo_duenos !== false) void saveOwnersOnly(false);
  };

  // ---- Qué se muestra para conectar, en el orden de la sección 3.8 ----
  const connectBlock = () => {
    if (cause === "global") return <p className="text-base text-text-secondary">{memoriaText.ai_connect_paused}</p>;
    if (cause === "org") return <p className="text-base text-text-secondary">{memoriaText.ai_connect_org_disabled(entidad)}</p>;
    if (cause === "plan")
      return (
        <div className="space-y-2 text-base text-text-secondary">
          <p>{memoriaText.ai_connect_no_plan}</p>
          {isOwner ? (
            <p>
              <ActionLink asChild>
                <a href={planContactMailto("Conectar una IA")}>{memoriaText.ai_connect_no_plan_owner}</a>
              </ActionLink>
            </p>
          ) : (
            <p>{memoriaText.ai_connect_no_plan_member}</p>
          )}
        </div>
      );
    if (cause === "owners") return <p className="text-base text-text-secondary">{memoriaText.ai_connect_owners_only(entidad)}</p>;
    return (
      <div className="space-y-4">
        {d.solo_duenos === null && !isOwner && <p className="text-base text-text-secondary">{memoriaText.ai_connect_owners_unknown(entidad)}</p>}
        {direccion ? (
          <div className="space-y-2">
            <p className="text-base text-text-secondary">{memoriaText.ai_connect_how}</p>
            <p dir="ltr" className={`text-base text-text ${styles.plain}`} data-testid="ai-address">
              {memoriaText.ai_connect_address_label(direccion)}
            </p>
            <Button size="sm" variant="secondary" onClick={() => void copyAddress(direccion)}>
              {memoriaText.ai_connect_copy}
            </Button>
          </div>
        ) : (
          <p role="alert" className="flex items-start gap-2 text-base text-danger">
            <AlertCircle className={`${styles.icon} mt-1`} aria-hidden="true" />
            <span>{memoriaText.ai_connect_address_error}</span>
          </p>
        )}
        {direccion &&
          (shownClients.length === 0 ? (
            <p className="text-base text-text-secondary">{memoriaText.ai_connect_no_clients}</p>
          ) : (
            <div className="space-y-4">
              {shownClients.map((c, i) => (
                <ClientSteps key={`${i}-${c.name}`} view={c} />
              ))}
            </div>
          ))}
      </div>
    );
  };

  const showSwitch = isOwner && d.interruptor !== false;

  return (
    <AnchorBlock id="conexiones-ia" label={memoriaText.ai_connections_title} className={PH_NO_CAPTURE}>
      {(copyLink) => (
        <SectionCard
          title={memoriaText.ai_connections_title}
          description={role === "investor" ? memoriaText.ai_connections_intro_fund(orgName) : memoriaText.ai_connections_intro(orgName)}
          action={copyLink}
        >
          <div className="space-y-6">
            {showSwitch && (
              <section className="space-y-3" aria-labelledby="conexiones-ia-quien">
                <h3 id="conexiones-ia-quien" className="text-base font-medium text-text">
                  {memoriaText.ai_who_can_connect_title}
                </h3>
                <RadioGroup
                  value={d.solo_duenos === null ? "" : d.solo_duenos ? "owners" : "all"}
                  onValueChange={onChoose}
                  aria-label={memoriaText.ai_who_can_connect_title}
                  aria-describedby="conexiones-ia-quien-ayuda"
                >
                  {(
                    [
                      ["all", memoriaText.ai_who_can_connect_all(orgName)],
                      ["owners", memoriaText.ai_who_can_connect_owners],
                    ] as const
                  ).map(([value, text]) => (
                    <label
                      key={value}
                      htmlFor={`conexiones-ia-quien-${value}`}
                      className={`flex ${styles.choiceCard} cursor-pointer items-start gap-2 rounded-btn border border-border-control bg-bg px-3 py-2 text-base hover:border-border-strong has-[[data-state=checked]]:border-text has-[:focus-visible]:shadow-focus`}
                    >
                      <RadioGroupItem id={`conexiones-ia-quien-${value}`} value={value} aria-disabled={switchBusy || undefined} className="mt-1 shrink-0" />
                      <span className="text-text">{text}</span>
                    </label>
                  ))}
                </RadioGroup>
                <p id="conexiones-ia-quien-ayuda" className="text-sm text-text-secondary">
                  {d.solo_duenos === null ? memoriaText.ai_who_can_connect_unknown : d.solo_duenos ? memoriaText.ai_owners_only_effect(orgName) : memoriaText.ai_who_can_connect_help}
                </p>
                {switchError && (
                  <p role="alert" className="text-sm text-danger">
                    {switchError}
                  </p>
                )}
                <p aria-live="polite" className="text-sm text-text-secondary">
                  {switchBusy ? memoriaText.ai_who_can_connect_saving : switchNote}
                </p>
                {reauth === "switch" && <ReauthPanel next={ROUTE} body={memoriaText.reauth_body_connect} />}
              </section>
            )}

            <section ref={listRef} tabIndex={-1} className={`space-y-3 ${styles.focusable}`} aria-label={memoriaText.ai_connections_list_label}>
              {list.length === 0 ? (
                <div className="space-y-2">
                  <p className="text-base text-text">{memoriaText.ai_connections_empty(orgName)}</p>
                  <p className="text-base text-text-secondary">{memoriaText.ai_connections_empty_help(entidad)}</p>
                </div>
              ) : (
                <>
                  <p className="text-sm text-text-secondary">{memoriaText.ai_connections_scope}</p>
                  <CardRows>
                    {list.map((c) => (
                      <CardRow key={c.id}>
                        <ConnectionRow conn={c} cause={cause} onDisconnect={() => setTarget(c)} />
                      </CardRow>
                    ))}
                  </CardRows>
                </>
              )}
            </section>

            <section className="space-y-3" aria-labelledby="conexiones-ia-conectar">
              <h3 id="conexiones-ia-conectar" className="text-base font-medium text-text">
                {memoriaText.ai_connect_title}
              </h3>
              {connectBlock()}
            </section>
          </div>

          {target && (
            <ConfirmationDialog
              open
              onOpenChange={(open) => {
                if (!open) closeDisconnect();
              }}
              variant="destructive"
              title={<Marked text={memoriaText.ai_disconnect_title(markedName(target.cliente))} />}
              description={memoriaText.ai_disconnect_body(orgName)}
              confirmLabel={memoriaText.ai_disconnect_action}
              busy={disconnecting}
              busyLabel={memoriaText.ai_disconnecting}
              onConfirm={() => void disconnect()}
              onCloseAutoFocus={(event) => {
                // Si la fila ya no existe (se desconectó), el foco pasa a la lista; si no, vuelve al botón que abrió el diálogo.
                const opener = document.querySelector<HTMLElement>(`[data-disconnect-id="${CSS.escape(target.id)}"]`);
                event.preventDefault();
                (opener ?? listRef.current)?.focus();
              }}
            >
              {disconnectError && (
                <p role="alert" className="text-base text-danger">
                  {disconnectError}
                </p>
              )}
            </ConfirmationDialog>
          )}

          {confirmOwners && (
            <ConfirmationDialog
              open
              onOpenChange={(open) => {
                if (!open) setConfirmOwners(false);
              }}
              title={memoriaText.ai_owners_only_confirm_title}
              description={memoriaText.ai_owners_only_confirm_body(orgName)}
              confirmLabel={memoriaText.ai_owners_only_confirm_action}
              busy={switchBusy}
              busyLabel={memoriaText.ai_who_can_connect_saving}
              onConfirm={() => void saveOwnersOnly(true)}
            />
          )}
        </SectionCard>
      )}
    </AnchorBlock>
  );
}

type ClientView = { name: string; pasos: string[]; url: string | null };

/** Un cliente se dibuja solo con nombre legible y con algo que hacer: pasos o un destino https. Si no, se descarta. */
function clientView(client: McpPublicClient): ClientView | null {
  const name = safeText(client?.nombre);
  const pasos = (Array.isArray(client?.pasos) ? client.pasos : []).map((p) => safeText(p)).filter((p) => p.trim());
  const url = httpsOrNull(client?.url_abrir);
  if (!name.trim() || (pasos.length === 0 && !url)) return null;
  return { name, pasos, url };
}

function ClientSteps({ view }: { view: ClientView }) {
  const { name, pasos, url } = view;
  return (
    <div className="space-y-2">
      {pasos.length > 0 && (
        <h4 className="text-base font-medium text-text">
          <Marked text={memoriaText.ai_connect_steps_title(markedName(name))} />
        </h4>
      )}
      {pasos.length > 0 && (
        <ol className="list-decimal space-y-1 pl-6 text-base text-text">
          {pasos.map((p, i) => (
            <li key={i} dir="auto" className={styles.plain}>
              {p}
            </li>
          ))}
        </ol>
      )}
      {url && (
        <p>
          <ActionLink asChild>
            <a href={url} target="_blank" rel="noopener noreferrer">
              <span>
                <Marked text={memoriaText.ai_connect_open_client(markedName(name))} />
              </span>
            </a>
          </ActionLink>
        </p>
      )}
    </div>
  );
}

function ConnectionRow({ conn: c, cause, onDisconnect }: { conn: McpConnection; cause: PauseCause; onDisconnect: () => void }) {
  const created = formatMemoryDateTime(c.creada);
  const lastUse = formatRelativeDay(c.ultimo_uso);
  const expires = formatMemoryDate(c.vence);
  const left = daysUntil(c.vence);
  const soon = left !== null && left <= 3;
  const label = cause === "plan" ? memoriaText.ai_connection_status_paused_plan : cause !== null ? memoriaText.ai_connection_status_paused : memoriaText.ai_connection_status;
  return (
    <div className="flex w-full min-w-0 flex-col gap-2" data-connection-id={c.id}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="neutral">{label}</Badge>
        <p dir="auto" className={`text-base font-medium text-text ${styles.plain}`}>
          <Marked text={memoriaText.ai_connection_client(markedName(c.cliente))} />
        </p>
      </div>
      <p className="text-sm text-text-secondary">
        {created && <span>{memoriaText.ai_connection_created(created)}</span>}
        {created && " · "}
        <span>{memoriaText.ai_connection_last_use(lastUse)}</span>
        {expires && (
          <>
            {" · "}
            <span className={soon ? "font-medium text-text" : undefined}>{memoriaText.ai_connection_expires(expires)}</span>
          </>
        )}
      </p>
      <div>
        <Button size="sm" variant="danger" data-disconnect-id={c.id} onClick={onDisconnect}>
          {memoriaText.ai_disconnect_button}
        </Button>
      </div>
    </div>
  );
}
