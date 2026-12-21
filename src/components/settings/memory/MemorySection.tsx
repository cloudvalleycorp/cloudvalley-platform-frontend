import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AlertCircle, Info } from "lucide-react";
import { ActionLink, Badge, Button, CardRow, CardRows, Switch } from "@/components/ds";
import { AnchorBlock } from "@/components/AnchorBlock";
import { EmptyState } from "@/components/EmptyState";
import { SectionCard } from "@/components/SectionCard";
import { SkeletonSection } from "@/components/SkeletonSection";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/contexts/AuthContext";
import {
  useConfirmProposal,
  useDiscardProposal,
  useMcpConnections,
  useMemoryCount,
  useMemoryEntries,
  useMemoryPending,
  useSetConfirmOption,
} from "@/hooks/useMemoria";
import { fetchCountPending, loginUrlFor, memoriaErrorKind, type MemoriaErrorKind, type MemoryEntry } from "@/lib/memoria";
import { formatMemoryDate, safeOrNull, safeText, typeLabel } from "@/lib/memoriaFormat";
import { entidadDe, markThirdParty, memoriaText } from "@/lib/memoriaText";
import { Marked } from "./Marked";
import { BLOCKING, pauseCause } from "./memoryLogic";
import { ProposalCard } from "./ProposalCard";
import { ReauthPanel } from "./ReauthPanel";
import { RevertDialog } from "./RevertDialog";
import styles from "./memory.module.css";

// Bloque Memoria de Configuración (docs/flows/memoria.md v9, secciones 3 a 7). Solo presentación: lee y escribe con los hooks existentes.
// Nada se da por hecho antes del servidor: tras cada escritura los hooks vuelven a leer el estado real.

// PostHog no captura lo que lleva esta clase (nada de memoria llega al análisis, sección 7, regla 5).
const PH_NO_CAPTURE = "ph-no-capture";

type View = "hidden" | "paused" | "login" | "loading" | "error" | "ready";

/** Qué hace el bloque ante un fallo de lectura (sección 5). */
function viewForError(kind: MemoriaErrorKind, requested: boolean): View {
  if (kind === "login") return "login";
  if (kind === "brain_disabled" || kind === "route_missing") return requested ? "paused" : "hidden";
  if (kind === "not_allowed" || kind === "role_not_allowed") return "hidden";
  return "error";
}

const readError = (kind: MemoriaErrorKind) => (kind === "read_limit" ? memoriaText.read_limit : memoriaText.memory_load_error);

type Reauth = { key: string; afterDisconnect?: boolean };

export function MemorySection({ requested = false, onReadyChange }: { requested?: boolean; onReadyChange?: (ready: boolean) => void }) {
  const { role, company_id, fund_id, company_name, fund_name, is_owner } = useAuth();
  const navigate = useNavigate();
  const applicable = (role === "user" && !!company_id) || (role === "investor" && !!fund_id);
  const entidad = entidadDe(role);
  const orgName = (role === "investor" ? fund_name : company_name)?.trim() || `tu ${entidad}`;

  const count = useMemoryCount(applicable);
  const ready = applicable && count.isSuccess;
  const puede = count.data?.puede_confirmar === true;
  const entries = useMemoryEntries(ready);
  const conns = useMcpConnections(ready);
  const pending = useMemoryPending(ready && puede);

  const confirmM = useConfirmProposal();
  const discardM = useDiscardProposal();
  const optionM = useSetConfirmOption();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [cardErr, setCardErr] = useState<Record<string, MemoriaErrorKind>>({});
  const [reauth, setReauth] = useState<Reauth | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [switchBusy, setSwitchBusy] = useState(false);
  const [revertFor, setRevertFor] = useState<MemoryEntry | null>(null);
  const [revertChecking, setRevertChecking] = useState<string | null>(null);
  const reloadedForbidden = useRef(false);
  const pendingTitleRef = useRef<HTMLHeadingElement>(null);

  // Un 403 recarga el estado antes de mostrar nada (vacío 7): una sola vez por carga, para no entrar en un ciclo.
  const pendingKind = pending.isError ? memoriaErrorKind(pending.error) : null;
  const { refetch: refetchCount } = count;
  useEffect(() => {
    if (pendingKind === "confirm_not_allowed" && !reloadedForbidden.current) {
      reloadedForbidden.current = true;
      void refetchCount();
    }
  }, [pendingKind, refetchCount]);

  // ---- Qué se ve ----
  let view: View;
  if (!applicable) view = "hidden";
  else if (count.isError) view = viewForError(memoriaErrorKind(count.error), requested);
  else if (count.isLoading || (ready && (entries.isLoading || conns.isLoading || pending.isLoading))) view = "loading";
  else if (entries.isError) view = viewForError(memoriaErrorKind(entries.error), requested);
  else view = "ready";

  const inUse = (entries.data?.entradas ?? [])
    .filter((e) => e.estado === "en_uso")
    .sort((a, b) => a.tipo.localeCompare(b.tipo, "es") || (a.titulo ?? "").localeCompare(b.titulo ?? "", "es"));
  const proposals = puede ? (pending.data?.propuestas ?? []) : [];
  const nPending = puede ? (count.data?.por_confirmar ?? proposals.length) : 0;
  const connList = conns.data?.connections ?? null;
  const visible = requested || conns.data?.org_habilitada === true || inUse.length > 0 || proposals.length > 0 || nPending > 0;
  if (view === "ready" && !visible) view = "hidden";

  // Una propuesta que vence con la pantalla abierta pierde Confirmar sin recargar: se vuelve a dibujar en el próximo vencimiento.
  const [, setTick] = useState(0);
  const nextExpiry = proposals.reduce<number | null>((min, p) => {
    const t = p.expires_at ? new Date(p.expires_at).getTime() : NaN;
    return Number.isNaN(t) || t <= Date.now() ? min : min === null || t < min ? t : min;
  }, null);
  useEffect(() => {
    if (nextExpiry === null) return;
    const id = setTimeout(() => setTick((n) => n + 1), Math.min(Math.max(nextExpiry - Date.now(), 0) + 50, 2_147_000_000));
    return () => clearTimeout(id);
  }, [nextExpiry]);

  const shown = view === "ready" || view === "paused" || view === "error";
  useEffect(() => {
    onReadyChange?.(shown);
    return () => onReadyChange?.(false);
  }, [shown, onReadyChange]);

  if (view === "hidden") return null;
  if (view === "login") return <Navigate to={loginUrlFor("/settings/memoria")} replace />;
  if (view === "loading") return <SkeletonSection rows={3} columns={2} label="Cargando la memoria" />;

  if (view === "paused") {
    return (
      <AnchorBlock id="memoria" label={memoriaText.memory_title} className={PH_NO_CAPTURE}>
        <p className="mt-2 text-base text-text-secondary">{memoriaText.memory_paused}</p>
      </AnchorBlock>
    );
  }

  if (view === "error") {
    const kind = memoriaErrorKind(count.isError ? count.error : entries.error);
    return (
      <AnchorBlock id="memoria" label={memoriaText.memory_title} className={PH_NO_CAPTURE}>
        {(copyLink) => (
          <SectionCard title={memoriaText.memory_title} action={copyLink}>
            <p role="alert" className="flex items-start gap-2 text-base text-danger">
              <AlertCircle className={`${styles.icon} mt-1`} aria-hidden="true" />
              <span>{readError(kind)}</span>
            </p>
            <div className="mt-3">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (count.isError) void count.refetch();
                  else void entries.refetch();
                }}
              >
                {memoriaText.retry}
              </Button>
            </div>
          </SectionCard>
        )}
      </AnchorBlock>
    );
  }

  // ---- Estado listo ----
  const c = count.data!;
  const ctx = { tieneConexion: (connList?.length ?? 0) > 0, entidad };
  const nConns = connList?.length ?? 0;
  const showConnLine = conns.isSuccess && (nConns > 0 || (conns.data?.org_habilitada === true && conns.data?.interruptor !== false));
  const archived = entries.data?.archivadas ?? 0;
  const connCause = conns.isSuccess && conns.data ? pauseCause(conns.data, role, is_owner === true) : null;

  const goLogin = () => navigate(loginUrlFor("/settings/memoria"));

  const focusAfter = (nextId: string | null) => {
    // Cuando una tarjeta sale, el foco pasa al título de la siguiente o, si no queda ninguna, al subtítulo.
    setTimeout(() => {
      const next = nextId ? Array.from(document.querySelectorAll<HTMLElement>("[data-proposal-focus]")).find((el) => el.dataset.proposalFocus === nextId) ?? null : null;
      (next ?? pendingTitleRef.current)?.focus();
    }, 0);
  };

  const focusCard = (id: string) =>
    setTimeout(() => Array.from(document.querySelectorAll<HTMLElement>("[data-proposal-focus]")).find((el) => el.dataset.proposalFocus === id)?.focus(), 0);

  const onProposalError = (kind: MemoriaErrorKind, id: string) => {
    if (kind === "login") return goLogin();
    if (kind === "reauth_required") return setReauth({ key: `proposal:${id}` });
    if (kind === "confirm_not_allowed") return void toast.error(memoriaText.confirm_not_allowed_now(entidad));
    if (kind === "proposal_expired") return void toast.error(memoriaText.proposal_expired(ctx));
    if (kind === "not_found") return void toast.error(memoriaText.proposal_not_found);
    if (kind === "read_limit") return void toast.error(memoriaText.read_limit);
    if (kind === "rate_limited") return void toast.error(memoriaText.rate_limited);
    setCardErr((prev) => ({ ...prev, [id]: kind }));
    // Si el error saca el botón Confirmar, el foco no se pierde: pasa a la tarjeta.
    if (BLOCKING.includes(kind)) focusCard(id);
  };

  const clearCard = (id: string) => {
    setCardErr((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => key !== id)));
    setReauth((r) => (r?.key === `proposal:${id}` ? null : r));
  };

  const act = async (p: { proposal_id: string; hash: string }, kind: "confirm" | "discard") => {
    if (busyId) return;
    const idx = proposals.findIndex((x) => x.proposal_id === p.proposal_id);
    const nextId = proposals[idx + 1]?.proposal_id ?? null;
    setBusyId(p.proposal_id);
    clearCard(p.proposal_id);
    try {
      if (kind === "confirm") {
        const r = await confirmM.mutateAsync(p);
        toast.success(r.ya_confirmada ? memoriaText.memory_already_confirmed : memoriaText.memory_confirmed(entidad));
      } else {
        await discardM.mutateAsync(p.proposal_id);
        toast.success(memoriaText.proposal_discarded);
      }
      focusAfter(nextId);
    } catch (e) {
      onProposalError(memoriaErrorKind(e), p.proposal_id);
    } finally {
      setBusyId(null);
    }
  };

  const onSwitch = async (next: boolean) => {
    if (switchBusy) return;
    setSwitchBusy(true);
    setSwitchError(null);
    try {
      const state = await fetchCountPending();
      if (!state.sesion_reciente) {
        setReauth({ key: "switch" });
        return;
      }
      setReauth((r) => (r?.key === "switch" ? null : r));
      const r = await optionM.mutateAsync(next);
      toast.success(r.solo_dueno_confirma ? memoriaText.owner_switch_on : memoriaText.owner_switch_off);
    } catch (e) {
      const kind = memoriaErrorKind(e);
      if (kind === "login") return goLogin();
      if (kind === "reauth_required") return setReauth({ key: "switch" });
      setSwitchError(
        kind === "not_allowed" ? memoriaText.owner_only(entidad) : kind === "read_limit" ? memoriaText.read_limit : kind === "rate_limited" ? memoriaText.rate_limited : memoriaText.owner_switch_error,
      );
    } finally {
      setSwitchBusy(false);
    }
  };

  const startRevert = async (entry: MemoryEntry) => {
    const sesion = entry.sesion_ia;
    if (!sesion || revertChecking) return;
    setRevertChecking(sesion);
    try {
      const state = await fetchCountPending();
      if (!state.sesion_reciente) setReauth({ key: `entry:${sesion}` });
      else setRevertFor(entry);
    } catch (e) {
      if (memoriaErrorKind(e) === "login") goLogin();
      else toast.error(memoriaText.generic_action_error);
    } finally {
      setRevertChecking(null);
    }
  };

  const revertCount = revertFor ? inUse.filter((e) => e.sesion_ia === revertFor.sesion_ia).length : 0;

  return (
    <AnchorBlock id="memoria" label={memoriaText.memory_title} className={PH_NO_CAPTURE}>
      {(copyLink) => (
        <SectionCard
          title={memoriaText.memory_title}
          description={memoriaText.memory_intro(orgName)}
          action={
            <>
              {puede && nPending > 0 && <StatusBadge isActive={false} inactiveLabel={memoriaText.pending_badge(nPending)} />}
              {copyLink}
            </>
          }
        >
          <div className="space-y-6">
            {role === "investor" && (
              <p className="flex items-start gap-2 text-base text-text-secondary">
                <Info className={`${styles.icon} mt-1`} aria-hidden="true" />
                <span>{memoriaText.fund_memory_notice}</span>
              </p>
            )}

            {showConnLine && (
              <div className="flex flex-wrap items-center gap-2 text-base text-text-secondary">
                <span>{connCause !== null && nConns > 0 ? memoriaText.memory_connections_line_paused(nConns) : memoriaText.memory_connections_line(nConns)}</span>
                <ActionLink asChild>
                  <Link to="/settings/conexiones-ia">{memoriaText.memory_connections_link}</Link>
                </ActionLink>
              </div>
            )}

            {!puede && c.solo_dueno_confirma && <p className="text-base text-text-secondary">{memoriaText.confirm_not_allowed_state(entidad)}</p>}
            {c.tiene_dueno_activo === false && <p className="text-base text-text-secondary">{memoriaText.memory_no_owner(entidad)}</p>}

            {puede && (
              <section className="space-y-3" aria-labelledby="memoria-por-confirmar">
                <h3 id="memoria-por-confirmar" ref={pendingTitleRef} tabIndex={-1} className={`text-base font-medium text-text ${styles.focusable}`}>
                  {memoriaText.pending_title}
                </h3>
                {pending.isError && pendingKind !== "confirm_not_allowed" ? (
                  <div className="space-y-2">
                    <p role="alert" className="flex items-start gap-2 text-base text-danger">
                      <AlertCircle className={`${styles.icon} mt-1`} aria-hidden="true" />
                      <span>{readError(memoriaErrorKind(pending.error))}</span>
                    </p>
                    <Button size="sm" variant="ghost" onClick={() => void pending.refetch()}>
                      {memoriaText.retry}
                    </Button>
                  </div>
                ) : proposals.length === 0 ? (
                  <p className="text-base text-text-secondary">{memoriaText.pending_empty}</p>
                ) : (
                  <div className="space-y-3">
                    <CardRows>
                      {proposals.map((p) => (
                        <CardRow key={p.proposal_id}>
                          <ProposalCard
                            proposal={p}
                            ctx={ctx}
                            error={cardErr[p.proposal_id] ?? null}
                            busy={busyId !== null}
                            reauth={reauth?.key === `proposal:${p.proposal_id}`}
                            onConfirm={() => void act(p, "confirm")}
                            onDiscard={() => void act(p, "discard")}
                          />
                        </CardRow>
                      ))}
                    </CardRows>
                    {pending.data?.truncado && <p className="text-sm text-text-secondary">{memoriaText.pending_truncated}</p>}
                  </div>
                )}
              </section>
            )}

            <section className="space-y-3" aria-labelledby="memoria-en-uso">
              {(inUse.length > 0 || archived > 0) && (
                <h3 id="memoria-en-uso" className="text-base font-medium text-text">
                  {memoriaText.entries_title}
                </h3>
              )}
              {inUse.length === 0 && proposals.length === 0 && nPending === 0 && <EmptyState bordered={false} title={memoriaText.memory_empty(entidad)} />}
              {inUse.length > 0 && (
                <CardRows>
                  {inUse.map((e) => (
                    <CardRow key={e.entry_id}>
                      <EntryRow
                        entry={e}
                        reauth={e.sesion_ia !== undefined && reauth?.key === `entry:${e.sesion_ia}` ? reauth : null}
                        checking={revertChecking !== null}
                        onRevert={() => void startRevert(e)}
                      />
                    </CardRow>
                  ))}
                </CardRows>
              )}
              {entries.data?.truncado && <p className="text-sm text-text-secondary">{memoriaText.entries_truncated}</p>}
              {archived > 0 && <p className="text-sm text-text-secondary">{memoriaText.archived_count(archived, entries.data?.archivadas_truncado === true)}</p>}
            </section>

            {c.es_dueno && (
              <section className="space-y-3" aria-labelledby="memoria-quien-confirma">
                <h3 id="memoria-quien-confirma" className="text-base font-medium text-text">
                  {memoriaText.owner_switch_title}
                </h3>
                <Switch
                  label={memoriaText.owner_switch_label}
                  hint={switchBusy ? memoriaText.owner_switch_saving : memoriaText.owner_switch_help}
                  error={switchError ?? undefined}
                  checked={c.solo_dueno_confirma}
                  disabled={switchBusy}
                  onCheckedChange={(v) => void onSwitch(v)}
                />
                {reauth?.key === "switch" && <ReauthPanel />}
              </section>
            )}
          </div>

          {revertFor?.sesion_ia && (
            <RevertDialog
              key={revertFor.sesion_ia}
              entry={revertFor}
              count={revertCount}
              truncated={entries.data?.truncado === true}
              connections={conns.isSuccess ? connList : null}
              ctx={ctx}
              onOpenChange={(open) => {
                if (!open) setRevertFor(null);
              }}
              onNeedReauth={(afterDisconnect) => setReauth({ key: `entry:${revertFor.sesion_ia}`, afterDisconnect })}
            />
          )}
        </SectionCard>
      )}
    </AnchorBlock>
  );
}

function EntryRow({ entry: e, reauth, checking, onRevert }: { entry: MemoryEntry; reauth: Reauth | null; checking: boolean; onRevert: () => void }) {
  const title = safeOrNull(e.titulo);
  const text = safeOrNull(e.texto);
  const day = formatMemoryDate(e.fecha);
  const metric = safeOrNull(e.metric_id);
  const reason = safeOrNull(e.motivo);
  const fragment = safeOrNull(e.fragmento_fuente);
  const author = safeOrNull(e.autor_nombre);
  const confirmedBy = safeOrNull(e.quien_confirmo_nombre);
  const cliente = e.conexion ? safeText(e.conexion.cliente) : null;
  return (
    <div className="flex w-full min-w-0 flex-col gap-2" data-entry-id={e.entry_id}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="neutral">{typeLabel(e.tipo)}</Badge>
        {e.version > 1 && <span className="text-sm text-text-secondary">{memoriaText.entry_version(e.version)}</span>}
      </div>
      {title && (
        <p dir="auto" className={`text-base font-medium text-text ${styles.plain}`}>
          {title}
        </p>
      )}
      {text && (
        <p dir="auto" className={`text-base text-text ${styles.plain}`}>
          {text}
        </p>
      )}
      {(metric || day) && (
        <p className="text-sm text-text-secondary">
          {metric && <span>{memoriaText.proposal_metric(metric)}</span>}
          {metric && day && " · "}
          {day && memoriaText.proposal_date(day)}
        </p>
      )}
      {reason && (
        <p dir="auto" className={`text-sm text-text-secondary ${styles.plain}`}>
          <span className="font-medium">{memoriaText.proposal_reason_label}: </span>
          {reason}
        </p>
      )}
      {fragment && (
        <p dir="auto" className={`text-sm text-text-secondary ${styles.plain}`}>
          <span className="font-medium">{memoriaText.proposal_fragment_label}: </span>
          {fragment}
        </p>
      )}
      <p className="text-sm text-text-secondary">
        <Marked text={cliente !== null ? memoriaText.entry_origin(author, cliente, markThirdParty) : memoriaText.entry_origin_no_connection(author, markThirdParty)} />
        {confirmedBy && (
          <>
            {" "}
            <Marked text={memoriaText.entry_confirmed_by(confirmedBy, markThirdParty)} />
          </>
        )}
      </p>
      {e.sesion_ia && (
        <div>
          <Button size="sm" variant="ghost" className="-ml-3" aria-disabled={checking || undefined} onClick={() => { if (!checking) onRevert(); }}>
            {memoriaText.revert_button}
          </Button>
        </div>
      )}
      {reauth && <ReauthPanel body={reauth.afterDisconnect ? memoriaText.revert_after_disconnect_reauth : undefined} />}
    </div>
  );
}
