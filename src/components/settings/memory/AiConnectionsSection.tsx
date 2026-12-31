import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AlertCircle } from "lucide-react";
import { ActionLink, Badge, Button, CardRow, CardRows } from "@/components/ds";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { AnchorBlock } from "@/components/AnchorBlock";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { SectionCard } from "@/components/SectionCard";
import { SkeletonSection } from "@/components/SkeletonSection";
import { useAuth } from "@/contexts/AuthContext";
import {
  useMcpConnections,
  useRevokeConnection,
  useSetOwnersOnly,
} from "@/hooks/useMemory";
import {
  fetchConnections,
  loginUrlFor,
  memoryErrorKind,
  type McpConnection,
  type McpConnectionsList,
  type McpPublicClient,
  type MemoryErrorKind,
} from "@/lib/memory";
import {
  daysUntil,
  formatMemoryDate,
  formatMemoryDateTime,
  formatRelativeDay,
  safeText,
} from "@/lib/memoryFormat";
import { entityOf, markThirdParty, memoryText } from "@/lib/memoryText";
import { Marked } from "./Marked";
import { pauseCause, type PauseCause } from "./memoryLogic";
import { ReauthPanel } from "./ReauthPanel";
import styles from "./memory.module.css";

// Bloque "Conexiones de IA", pestaña Integraciones de Configuración (id ai-connections; docs/flows/memoria.md, sección 3.8). Solo presentación: los permisos son del servidor.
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

export function AiConnectionsSection({
  requested = false,
  onReadyChange,
}: {
  requested?: boolean;
  onReadyChange?: (ready: boolean) => void;
}) {
  const { role, company_id, fund_id, company_name, fund_name, is_owner } =
    useAuth();
  const navigate = useNavigate();
  const applicable =
    (role === "user" && !!company_id) || (role === "investor" && !!fund_id);
  const entity = entityOf(role);
  const orgName =
    (role === "investor" ? fund_name : company_name)?.trim() || `tu ${entity}`;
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
  let view: "hidden" | "login" | "loading" | "error" | "unavailable" | "ready";
  if (!applicable) view = "hidden";
  else if (conns.isError) {
    const kind = memoryErrorKind(conns.error);
    const notAllowed = kind === "not_allowed" || kind === "role_not_allowed";
    view =
      kind === "login"
        ? "login"
        : notAllowed
          ? requested
            ? "unavailable"
            : "hidden"
          : requested
            ? "error"
            : "hidden";
  } else if (conns.isLoading || !data) view = "loading";
  else
    view =
      requested ||
      list.length > 0 ||
      (data.org_enabled === true && data.switch !== false)
        ? "ready"
        : "hidden";

  // Lo que avisa al foco por ruta: el bloque está visible y con su id en el DOM.
  const shown = view === "ready" || view === "error" || view === "unavailable";
  useEffect(() => {
    onReadyChange?.(shown);
    return () => onReadyChange?.(false);
  }, [shown, onReadyChange]);

  if (view === "hidden") return null;
  if (view === "login") return <Navigate to={loginUrlFor(ROUTE)} replace />;
  if (view === "loading")
    return (
      <SkeletonSection
        rows={3}
        columns={2}
        label="Cargando las conexiones de IA"
      />
    );

  if (view === "unavailable") {
    return (
      <AnchorBlock
        id="ai-connections"
        label={memoryText.ai_connections_title}
        className={PH_NO_CAPTURE}
      >
        {(copyLink) => (
          <SectionCard
            title={memoryText.ai_connections_title}
            action={copyLink}
          >
            <div className="space-y-6">
              <p className="text-base text-text-secondary">
                {memoryText.ai_connections_unavailable}
                <ActionLink asChild>
                  <a href="mailto:team@cloudvalley.vc">team@cloudvalley.vc</a>
                </ActionLink>
                .
              </p>
            </div>
          </SectionCard>
        )}
      </AnchorBlock>
    );
  }

  if (view === "error") {
    return (
      <AnchorBlock
        id="ai-connections"
        label={memoryText.ai_connections_title}
        className={PH_NO_CAPTURE}
      >
        {(copyLink) => (
          <SectionCard
            title={memoryText.ai_connections_title}
            action={copyLink}
          >
            <p
              role="alert"
              className="flex items-start gap-2 text-base text-danger"
            >
              <AlertCircle
                className={`${styles.icon} mt-1`}
                aria-hidden="true"
              />
              <span>{memoryText.ai_connections_load_error}</span>
            </p>
            <div className="mt-3">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void conns.refetch()}
              >
                {memoryText.retry}
              </Button>
            </div>
            <div className="mt-6">
              <CanDoBlock role={role} isOwner={isOwner} />
            </div>
          </SectionCard>
        )}
      </AnchorBlock>
    );
  }

  // ---- Estado listo ----
  const d = data as McpConnectionsList;
  const direction = httpsOrNull(d.direction);
  const shownClients = (Array.isArray(d.clients) ? d.clients : [])
    .map(clientView)
    .filter((c): c is ClientView => c !== null);

  const cause = pauseCause(d, role, isOwner);
  const goLogin = () => navigate(loginUrlFor(ROUTE));

  const copyAddress = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(memoryText.ai_connect_copied);
    } catch {
      toast.error(memoryText.ai_connect_copy_error);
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
      toast.success(memoryText.ai_disconnected);
      closeDisconnect();
    } catch (e) {
      const kind = memoryErrorKind(e);
      if (kind === "login") return goLogin();
      if (kind === "connection_not_available") {
        // No significa "ya estaba desconectada": se decide por la lista (sección 3.8).
        const fresh = await fetchConnections().catch(() => null);
        if (fresh && !fresh.connections.some((c) => c.id === id)) {
          toast.success(memoryText.ai_not_in_list);
          closeDisconnect();
          return;
        }
      }
      setDisconnectError(memoryText.ai_disconnect_error);
    } finally {
      setDisconnecting(false);
    }
  };

  const saveOwnersOnly = async (value: boolean) => {
    if (switchBusy) return;
    setSwitchBusy(true);
    setSwitchError(null);
    setSwitchNote(null);
    try {
      // Antes de enviar se vuelve a leer el valor vigente: si ya vale lo elegido, no se escribe nada.
      const fresh = await fetchConnections();
      if (fresh.owners_only === value) {
        await conns.refetch();
        setSwitchNote(memoryText.ai_who_can_connect_already);
        return;
      }
      setReauth((r) => (r === "switch" ? null : r));
      await ownersM.mutateAsync(value);
      toast.success(memoryText.ai_who_can_connect_saved);
    } catch (e) {
      const kind: MemoryErrorKind = memoryErrorKind(e);
      if (kind === "login") return goLogin();
      if (kind === "reauth_required") return setReauth("switch");
      setSwitchError(
        kind === "rate_limited"
          ? memoryText.rate_limited
          : memoryText.ai_who_can_connect_error,
      );
    } finally {
      setSwitchBusy(false);
      setConfirmOwners(false);
    }
  };

  const onChoose = (next: string) => {
    if (switchBusy) return;
    if (next === "owners" && d.owners_only !== true) setConfirmOwners(true);
    else if (next === "all" && d.owners_only !== false)
      void saveOwnersOnly(false);
  };

  // ---- La causa de bloqueo va primero; "Conectar una IA" solo cuando se puede conectar ----
  const causeBlock = () => {
    if (cause === "global")
      return (
        <p className="text-base text-text-secondary">
          {memoryText.ai_connect_paused}
          {list.length > 0 && memoryText.ai_connect_paused_saved}
        </p>
      );
    if (cause === "org")
      return (
        <p className="text-base text-text-secondary">
          {memoryText.ai_connect_org_disabled(entity)}
        </p>
      );
    if (cause === "plan")
      return (
        <div className="space-y-2 text-base text-text-secondary">
          <p>
            {list.length === 0
              ? memoryText.ai_connect_no_plan_empty
              : isOwner
                ? memoryText.ai_connect_no_plan
                : d.owners_only === true
                  ? memoryText.ai_connect_no_plan_saved_member_owners_only
                  : memoryText.ai_connect_no_plan_saved_member}
          </p>
          {isOwner ? (
            <p>
              <ActionLink asChild>
                <Link to="/plan">{memoryText.ai_connect_no_plan_see_plan}</Link>
              </ActionLink>
            </p>
          ) : (
            <p>{memoryText.ai_connect_no_plan_member(entity)}</p>
          )}
        </div>
      );
    if (cause === "owners")
      return (
        <p className="text-base text-text-secondary">
          {memoryText.ai_connect_owners_only(entity)}
        </p>
      );
    return null;
  };

  const connectBlock = () => (
    <div className="space-y-4">
      {d.owners_only === null && !isOwner && (
        <p className="text-base text-text-secondary">
          {memoryText.ai_connect_owners_unknown(entity)}
        </p>
      )}
      {direction ? (
        <div className="space-y-2">
          {list.length === 0 && shownClients.some((c) => c.url) ? (
            <p className="text-base text-text-secondary">
              {memoryText.ai_connect_first_step(entity)}
            </p>
          ) : (
            shownClients.some((c) => c.url) && (
              <p className="text-base text-text-secondary">
                {memoryText.ai_connect_how}
              </p>
            )
          )}
          <p
            dir="ltr"
            className={`text-base text-text ${styles.plain}`}
            data-testid="ai-address"
          >
            {memoryText.ai_connect_address_label(direction)}
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void copyAddress(direction)}
          >
            {memoryText.ai_connect_copy}
          </Button>
        </div>
      ) : (
        <p
          role="alert"
          className="flex items-start gap-2 text-base text-danger"
        >
          <AlertCircle className={`${styles.icon} mt-1`} aria-hidden="true" />
          <span>{memoryText.ai_connect_address_error}</span>
        </p>
      )}
      {direction &&
        (shownClients.length === 0 ? (
          <p className="text-base text-text-secondary">
            {memoryText.ai_connect_no_clients}
          </p>
        ) : (
          <div className="space-y-4">
            {shownClients.map((c, i) => (
              <ClientSteps key={`${i}-${c.name}`} view={c} />
            ))}
          </div>
        ))}
    </div>
  );

  const showSwitch = isOwner && d.switch !== false;

  return (
    <AnchorBlock
      id="ai-connections"
      label={memoryText.ai_connections_title}
      className={PH_NO_CAPTURE}
    >
      {(copyLink) => (
        <SectionCard
          title={memoryText.ai_connections_title}
          description={memoryText.ai_connections_intro(orgName)}
          action={copyLink}
        >
          <div className="space-y-6">
            {cause !== null && causeBlock()}

            <CanDoBlock role={role} isOwner={isOwner} />

            {/* Sin conexiones y con una causa de bloqueo, solo se dice la causa (arriba). */}
            {(list.length > 0 || cause === null) && (
              <section
                ref={listRef}
                tabIndex={-1}
                className={`space-y-3 ${styles.focusable}`}
                aria-label={memoryText.ai_connections_list_label}
              >
                {list.length === 0 ? (
                  <div className="space-y-2">
                    <p className="text-base text-text">
                      {memoryText.ai_connections_empty(orgName)}
                    </p>
                    {cause === null && (
                      <p className="text-base text-text-secondary">
                        {memoryText.ai_connections_empty_help}
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                    <p className="text-sm text-text-secondary">
                      {memoryText.ai_connections_scope}
                    </p>
                    <CardRows>
                      {list.map((c) => (
                        <CardRow key={c.id}>
                          <ConnectionRow
                            conn={c}
                            cause={cause}
                            onDisconnect={() => setTarget(c)}
                          />
                        </CardRow>
                      ))}
                    </CardRows>
                  </>
                )}
              </section>
            )}

            {cause === null && (
              <section
                className="space-y-3"
                aria-labelledby="conexiones-ia-conectar"
              >
                <h3
                  id="conexiones-ia-conectar"
                  className="text-base font-medium text-text"
                >
                  {memoryText.ai_connect_title}
                </h3>
                {connectBlock()}
              </section>
            )}

            {showSwitch && (
              <section
                className="space-y-3"
                aria-labelledby="conexiones-ia-quien"
              >
                <h3
                  id="conexiones-ia-quien"
                  className="text-base font-medium text-text"
                >
                  {memoryText.ai_who_can_connect_title}
                </h3>
                <RadioGroup
                  value={
                    d.owners_only === null
                      ? ""
                      : d.owners_only
                        ? "owners"
                        : "all"
                  }
                  onValueChange={onChoose}
                  aria-label={memoryText.ai_who_can_connect_title}
                  aria-describedby="conexiones-ia-quien-ayuda"
                >
                  {(
                    [
                      ["all", memoryText.ai_who_can_connect_all(orgName)],
                      ["owners", memoryText.ai_who_can_connect_owners],
                    ] as const
                  ).map(([value, text]) => (
                    <label
                      key={value}
                      htmlFor={`conexiones-ia-quien-${value}`}
                      className={`flex ${styles.choiceCard} cursor-pointer items-start gap-2 rounded-btn border border-border-control bg-bg px-3 py-2 text-base hover:border-border-strong has-[[data-state=checked]]:border-text has-[:focus-visible]:shadow-focus`}
                    >
                      <RadioGroupItem
                        id={`conexiones-ia-quien-${value}`}
                        value={value}
                        aria-disabled={switchBusy || undefined}
                        className="mt-1 shrink-0"
                      />
                      <span className="text-text">{text}</span>
                    </label>
                  ))}
                </RadioGroup>
                <p
                  id="conexiones-ia-quien-ayuda"
                  className="text-sm text-text-secondary"
                >
                  {d.owners_only === null
                    ? memoryText.ai_who_can_connect_unknown
                    : d.owners_only
                      ? memoryText.ai_owners_only_effect(orgName)
                      : role === "investor"
                        ? memoryText.ai_who_can_connect_help
                        : memoryText.ai_who_can_connect_help_startup}
                </p>
                {switchError && (
                  <p role="alert" className="text-sm text-danger">
                    {switchError}
                  </p>
                )}
                <p aria-live="polite" className="text-sm text-text-secondary">
                  {switchBusy
                    ? memoryText.ai_who_can_connect_saving
                    : switchNote}
                </p>
                {reauth === "switch" && (
                  <ReauthPanel
                    next={ROUTE}
                    body={memoryText.reauth_body_connect}
                  />
                )}
              </section>
            )}
          </div>

          {target && (
            <ConfirmationDialog
              open
              onOpenChange={(open) => {
                if (!open) closeDisconnect();
              }}
              variant="destructive"
              title={
                <Marked
                  text={memoryText.ai_disconnect_title(
                    markedName(target.client),
                  )}
                />
              }
              description={memoryText.ai_disconnect_body(orgName, entity)}
              confirmLabel={memoryText.ai_disconnect_action}
              busy={disconnecting}
              busyLabel={memoryText.ai_disconnecting}
              onConfirm={() => void disconnect()}
              onCloseAutoFocus={(event) => {
                // Si la fila ya no existe (se desconectó), el foco pasa a la lista; si no, vuelve al botón que abrió el diálogo.
                const opener = document.querySelector<HTMLElement>(
                  `[data-disconnect-id="${CSS.escape(target.id)}"]`,
                );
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
              title={memoryText.ai_owners_only_confirm_title}
              description={memoryText.ai_owners_only_confirm_body(orgName)}
              confirmLabel={memoryText.ai_owners_only_confirm_action}
              busy={switchBusy}
              busyLabel={memoryText.ai_who_can_connect_saving}
              onConfirm={() => void saveOwnersOnly(true)}
            />
          )}
        </SectionCard>
      )}
    </AnchorBlock>
  );
}

/** Qué puede hacer la IA conectada según el rol (herramientas verificadas en el servidor). Solo para startup y fondo. */
function CanDoBlock({ role, isOwner }: { role: string | null | undefined; isOwner: boolean }) {
  const fund = role === "investor";
  const items = fund ? memoryText.ai_can_do_fund : memoryText.ai_can_do_startup(isOwner);
  return (
    <section
      className="space-y-3"
      aria-labelledby="conexiones-ia-que-puedes"
      data-testid="ai-can-do"
    >
      <h3
        id="conexiones-ia-que-puedes"
        className="text-base font-medium text-text"
      >
        {memoryText.ai_can_do_title}
      </h3>
      <ul className="list-disc space-y-1 pl-6 text-base text-text">
        {items.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
      {!fund && (
        <p className="text-base text-text-secondary">
          {memoryText.ai_can_do_startup_note}
        </p>
      )}
      <p className="text-base text-text-secondary">
        {fund
          ? memoryText.ai_can_do_fund_not_yet
          : memoryText.ai_can_do_startup_not_yet}
      </p>
    </section>
  );
}

type ClientView = { name: string; steps: string[]; url: string | null };

/** Un cliente se dibuja solo con nombre legible y con algo que hacer: pasos o un destino https. Si no, se descarta. */
function clientView(client: McpPublicClient): ClientView | null {
  const name = safeText(client?.name);
  const steps = (Array.isArray(client?.steps) ? client.steps : [])
    .map((p) => safeText(p))
    .filter((p) => p.trim());
  const url = httpsOrNull(client?.open_url);
  if (!name.trim() || (steps.length === 0 && !url)) return null;
  return { name, steps, url };
}

function ClientSteps({ view }: { view: ClientView }) {
  const { name, steps, url } = view;
  return (
    <div className="space-y-2">
      {steps.length > 0 && (
        <h4 className="text-base font-medium text-text">
          <Marked text={memoryText.ai_connect_steps_title(markedName(name))} />
        </h4>
      )}
      {steps.length > 0 && (
        <ol className="list-decimal space-y-1 pl-6 text-base text-text">
          {steps.map((p, i) => (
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
                <Marked
                  text={memoryText.ai_connect_open_client(markedName(name))}
                />
              </span>
            </a>
          </ActionLink>
        </p>
      )}
    </div>
  );
}

function ConnectionRow({
  conn: c,
  cause,
  onDisconnect,
}: {
  conn: McpConnection;
  cause: PauseCause;
  onDisconnect: () => void;
}) {
  const created = formatMemoryDateTime(c.created);
  const lastUse = formatRelativeDay(c.last_used);
  const expires = formatMemoryDate(c.expires);
  const left = daysUntil(c.expires);
  const soon = left !== null && left <= 3;
  const label =
    cause === "plan"
      ? memoryText.ai_connection_status_paused_plan
      : cause !== null
        ? memoryText.ai_connection_status_paused
        : memoryText.ai_connection_status;
  return (
    <div
      className="flex w-full min-w-0 flex-col gap-2"
      data-connection-id={c.id}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="neutral">{label}</Badge>
        <p
          dir="auto"
          className={`text-base font-medium text-text ${styles.plain}`}
        >
          <Marked
            text={memoryText.ai_connection_client(markedName(c.client))}
          />
        </p>
      </div>
      <p className="text-sm text-text-secondary">
        {created && <span>{memoryText.ai_connection_created(created)}</span>}
        {created && " · "}
        <span>{memoryText.ai_connection_last_use(lastUse)}</span>
        {expires && (
          <>
            {" · "}
            <span className={soon ? "font-medium text-text" : undefined}>
              {memoryText.ai_connection_expires(expires)}
            </span>
          </>
        )}
      </p>
      <div>
        <Button
          size="sm"
          variant="danger"
          data-disconnect-id={c.id}
          onClick={onDisconnect}
        >
          {memoryText.ai_disconnect_button}
        </Button>
      </div>
    </div>
  );
}
