import { useEffect, useId, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AlertCircle, ChevronRight, Info } from "lucide-react";
import { ActionLink, Badge, Button, CardRow, CardRows, InteractiveCard, Switch } from "@/components/ds";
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
  useWriteEntry,
} from "@/hooks/useMemory";
import { buildWriteBody, fetchCountPending, loginUrlFor, memoryErrorKind, type MemoryErrorKind, type MemoryEntry, type WriteResult } from "@/lib/memory";
import { formatMemoryDate, safeOrNull, safeText, typeLabel } from "@/lib/memoryFormat";
import { entityOf, markThirdParty, memoryText, pendingWriteText, toastDurationMs } from "@/lib/memoryText";
import { EntryDetailDialog } from "./EntryDetailDialog";
import { EntryFormDialog, type Draft } from "./EntryFormDialog";
import { Marked } from "./Marked";
import { BLOCKING, connectionRevertState, pauseCause, undoFailureText, writeFailure } from "./memoryLogic";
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
function viewForError(kind: MemoryErrorKind, requested: boolean): View {
  if (kind === "login") return "login";
  if (kind === "brain_disabled" || kind === "route_missing") return requested ? "paused" : "hidden";
  if (kind === "not_allowed" || kind === "role_not_allowed") return "hidden";
  return "error";
}

const readError = (kind: MemoryErrorKind) => (kind === "read_limit" ? memoryText.read_limit : memoryText.memory_load_error);

type Reauth = { key: string; afterDisconnect?: boolean };

/** Diálogo abierto de la escritura a mano. El detalle queda debajo de Editar y Archivar: al cerrarlos, el foco vuelve al botón que los abrió. */
/** La edición guarda un snapshot de la entrada al abrir (B1): si la lista cambia, el formulario no desaparece. */
type Panel = { kind: "create"; initial?: Draft } | { kind: "edit"; entry: MemoryEntry } | null;

/** El archivado se puede deshacer 120 s en el servidor; el aviso con "Deshacer" dura lo que el diseño registra (10 s, con pausa por foco o puntero). */
const UNDO_TOAST_MS = 10_000;

export function MemorySection({ requested = false, onReadyChange, onSettledChange }: { requested?: boolean; onReadyChange?: (ready: boolean) => void; onSettledChange?: (settled: boolean) => void }) {
  const { role, company_id, fund_id, company_name, fund_name, is_owner } = useAuth();
  const navigate = useNavigate();
  const applicable = (role === "user" && !!company_id) || (role === "investor" && !!fund_id);
  const entity = entityOf(role);
  const orgName = (role === "investor" ? fund_name : company_name)?.trim() || `tu ${entity}`;

  const count = useMemoryCount(applicable);
  const ready = applicable && count.isSuccess;
  const puede = count.data?.can_confirm === true;
  const entries = useMemoryEntries(ready);
  const conns = useMcpConnections(ready);
  const pending = useMemoryPending(ready && puede);

  const confirmM = useConfirmProposal();
  const discardM = useDiscardProposal();
  const optionM = useSetConfirmOption();
  const writeM = useWriteEntry();

  const [busyId, setBusyId] = useState<string | null>(null);
  const [cardErr, setCardErr] = useState<Record<string, MemoryErrorKind>>({});
  const [reauth, setReauth] = useState<Reauth | null>(null);
  const [revertArchiveReauth, setRevertArchiveReauth] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [switchBusy, setSwitchBusy] = useState(false);
  const [revertFor, setRevertFor] = useState<MemoryEntry | null>(null);
  const [revertChecking, setRevertChecking] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [archiveReauth, setArchiveReauth] = useState(false);
  const archiving = useRef(false);
  // Un Deshacer que ya escribió: el detalle de la entrada (que pudo cambiar) se cierra y, al cerrar el resultado, el foco va a "En uso".
  const reverted = useRef(false);
  const entriesTitleRef = useRef<HTMLHeadingElement>(null);
  const reloadedForbidden = useRef(false);
  const pendingTitleRef = useRef<HTMLHeadingElement>(null);

  // Un 403 recarga el estado antes de mostrar nada (vacío 7): una sola vez por carga, para no entrar en un ciclo.
  const pendingKind = pending.isError ? memoryErrorKind(pending.error) : null;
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
  else if (count.isError) view = viewForError(memoryErrorKind(count.error), requested);
  else if (count.isLoading || (ready && (entries.isLoading || conns.isLoading || pending.isLoading))) view = "loading";
  else if (entries.isError) view = viewForError(memoryErrorKind(entries.error), requested);
  else view = "ready";

  const inUse = (entries.data?.entries ?? [])
    .filter((e) => e.state === "in_use")
    .sort((a, b) => a.type.localeCompare(b.type, "es") || (a.title ?? "").localeCompare(b.title ?? "", "es"));
  const proposals = puede ? (pending.data?.proposals ?? []) : [];
  const nPending = puede ? (count.data?.to_confirm ?? proposals.length) : 0;
  const connList = conns.data?.connections ?? null;
  const visible = requested || conns.data?.org_enabled === true || inUse.length > 0 || proposals.length > 0 || nPending > 0;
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
  // Ya decidió si se ve o no (deja de cargar): la pantalla usa esto para no mostrar una pestaña vacía ni saltar de pestaña mientras carga.
  const settled = view !== "loading";
  useEffect(() => {
    onSettledChange?.(settled);
    return () => onSettledChange?.(false);
  }, [settled, onSettledChange]);

  if (view === "hidden") return null;
  if (view === "login") return <Navigate to={loginUrlFor("/settings/memoria")} replace />;
  if (view === "loading") return <SkeletonSection rows={3} columns={2} label="Cargando la memoria" />;

  if (view === "paused") {
    return (
      <AnchorBlock id="memory" label={memoryText.memory_title} className={PH_NO_CAPTURE}>
        <p className="mt-2 text-base text-text-secondary">{memoryText.memory_paused}</p>
      </AnchorBlock>
    );
  }

  if (view === "error") {
    const kind = memoryErrorKind(count.isError ? count.error : entries.error);
    return (
      <AnchorBlock id="memory" label={memoryText.memory_title} className={PH_NO_CAPTURE}>
        {(copyLink) => (
          <SectionCard title={memoryText.memory_title} action={copyLink}>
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
                {memoryText.retry}
              </Button>
            </div>
          </SectionCard>
        )}
      </AnchorBlock>
    );
  }

  // ---- Estado listo ----
  const c = count.data!;
  const ctx = { hasConnection: (connList?.length ?? 0) > 0, entity };
  const nConns = connList?.length ?? 0;
  const showConnLine = conns.isSuccess && (nConns > 0 || (conns.data?.org_enabled === true && conns.data?.switch !== false));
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

  const onProposalError = (kind: MemoryErrorKind, id: string) => {
    if (kind === "login") return goLogin();
    if (kind === "reauth_required") return setReauth({ key: `proposal:${id}` });
    if (kind === "confirm_not_allowed") return void toast.error(memoryText.confirm_not_allowed_now(entity));
    if (kind === "proposal_expired") return void toast.error(memoryText.proposal_expired(ctx));
    if (kind === "not_found") return void toast.error(memoryText.proposal_not_found);
    if (kind === "read_limit") return void toast.error(memoryText.read_limit);
    if (kind === "rate_limited") return void toast.error(memoryText.rate_limited);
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
        toast.success(r.already_confirmed ? memoryText.memory_already_confirmed : memoryText.memory_confirmed(entity));
      } else {
        await discardM.mutateAsync(p.proposal_id);
        toast.success(memoryText.proposal_discarded);
      }
      focusAfter(nextId);
    } catch (e) {
      onProposalError(memoryErrorKind(e), p.proposal_id);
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
      if (!state.recent_session) {
        setReauth({ key: "switch" });
        return;
      }
      setReauth((r) => (r?.key === "switch" ? null : r));
      const r = await optionM.mutateAsync(next);
      toast.success(r.owner_only_confirms ? memoryText.owner_switch_on : memoryText.owner_switch_off);
    } catch (e) {
      const kind = memoryErrorKind(e);
      if (kind === "login") return goLogin();
      if (kind === "reauth_required") return setReauth({ key: "switch" });
      setSwitchError(
        kind === "not_allowed" ? memoryText.owner_only(entity) : kind === "read_limit" ? memoryText.read_limit : kind === "rate_limited" ? memoryText.rate_limited : memoryText.owner_switch_error,
      );
    } finally {
      setSwitchBusy(false);
    }
  };

  const startRevert = async (entry: MemoryEntry) => {
    const session = entry.ai_session;
    if (!session || revertChecking) return;
    // Si todo lo de esta IA lo editó una persona, no hay nada destructivo que pedir: se abre sin exigir reingreso.
    if (connectionRevertState(inUse, session, entries.data?.truncated === true).allEdited) {
      setRevertFor(entry);
      return;
    }
    setRevertChecking(session);
    try {
      const state = await fetchCountPending();
      if (!state.recent_session) {
        // El detalle sigue abierto: el panel aparece dentro, junto al botón que se pulsó.
        setReauth({ key: `entry:${session}` });
      } else {
        setReauth((r) => (r?.key.startsWith("entry:") ? null : r));
        setRevertFor(entry);
      }
    } catch (e) {
      if (memoryErrorKind(e) === "login") goLogin();
      else toast.error(memoryText.generic_action_error);
    } finally {
      setRevertChecking(null);
    }
  };

  // ---- Escritura a mano ----
  const allEntries = entries.data?.entries ?? [];
  const detailEntry = detailId ? (allEntries.find((x) => x.entry_id === detailId && x.state === "in_use") ?? null) : null;
  const canConfirmWrite = entries.data?.can_confirm ?? puede;

  // Después de archivar, la fila ya no existe: el foco pasa al título de la lista.
  const focusList = () => setTimeout(() => entriesTitleRef.current?.focus(), 0);

  const cancelPending = async (proposalId: string) => {
    try {
      await discardM.mutateAsync(proposalId);
      toast.success(memoryText.write_pending_cancelled);
    } catch (e) {
      if (memoryErrorKind(e) === "login") return goLogin();
      toast.error(memoryText.write_pending_cancel_error);
    }
  };

  /** 202: nunca dice "Guardado" ni ofrece Deshacer; la única acción es Cancelar, que descarta la propuesta propia. */
  const announcePending = (r: Extract<WriteResult, { state: "pending" }>) => {
    const text = pendingWriteText(r.action, r.pending_by, entity);
    toast.success(text, { duration: toastDurationMs(text), action: { label: memoryText.write_pending_cancel, onClick: () => void cancelPending(r.proposal_id) } });
  };

  const onSaved = (r: WriteResult, info: { action: "create" | "replace"; entry?: MemoryEntry }) => {
    setPanel(null);
    if (r.state === "pending") {
      announcePending(r);
      return;
    }
    toast.success(info.action === "create" ? memoryText.write_saved_create(entity) : memoryText.write_saved_edit);
    // El `entry_id` cambia en cada versión: el detalle sigue la versión nueva.
    if (info.action === "replace" && r.entry_id) setDetailId(r.entry_id);
  };

  const undoArchive = async (entry: MemoryEntry, version: number) => {
    const rule = entry.type === "metric_rule";
    try {
      await writeM.mutateAsync(buildWriteBody({ action: "restore", entry_id: entry.entry_id, restore_version: version }));
      toast.success(memoryText.archive_undone);
    } catch (e) {
      const f = writeFailure(e, { action: "restore", entity });
      if (f.type === "login") return goLogin();
      const again: Draft = { type: entry.type, title: safeText(entry.title), text: safeText(entry.text) };
      // 8g: una regla de métrica no se puede crear a mano: no hay "Crear de nuevo".
      const text = rule ? memoryText.archive_undo_rule_failed : undoFailureText(e);
      toast.error(text, { duration: toastDurationMs(text), action: rule ? undefined : { label: memoryText.write_again, onClick: () => setPanel({ kind: "create", initial: again }) } });
    }
  };

  /** Archivar no pide confirmación: archiva y avisa con "Deshacer". `from`: desde el detalle (errores en el detalle) o desde la lista del resultado de deshacer (errores en aviso). */
  const doArchive = async (entry: MemoryEntry, from: "detail" | "list" = "detail") => {
    if (archiving.current || writeM.isPending) return;
    archiving.current = true;
    setArchiveError(null);
    setArchiveReauth(false);
    setRevertArchiveReauth(false);
    try {
      const r = await writeM.mutateAsync(buildWriteBody({ action: "archive", entry_id: entry.entry_id }));
      setDetailId(null);
      setPanel(null);
      if (from === "detail") focusList();
      if (r.state === "pending") return announcePending(r);
      const version = r.restore_version;
      const metric = safeOrNull(entry.metric_id);
      toast.success(entry.type === "metric_rule" && metric ? memoryText.archive_done_rule(metric) : memoryText.archive_done, {
        duration: UNDO_TOAST_MS,
        action: version ? { label: memoryText.archive_undo, onClick: () => void undoArchive(entry, version) } : undefined,
      });
    } catch (e) {
      const f = writeFailure(e, { action: "archive", entity });
      if (f.type === "login") return goLogin();
      if (f.type === "reauth") {
        if (from === "detail") setArchiveReauth(true);
        else setRevertArchiveReauth(true);
        return;
      }
      if (f.type === "reload") {
        setDetailId(null);
        toast.error(f.text);
        return;
      }
      const text = f.type === "form" || f.type === "field" ? f.text : memoryText.write_error_generic;
      if (from === "detail") setArchiveError(text);
      else toast.error(text);
    } finally {
      archiving.current = false;
    }
  };

  const entryReauth = reauth?.key.startsWith("entry:") === true;
  const revertCount = revertFor ? inUse.filter((e) => e.ai_session === revertFor.ai_session && e.edited_by_person !== true).length : 0;

  return (
    <AnchorBlock id="memory" label={memoryText.memory_title} className={PH_NO_CAPTURE}>
      {(copyLink) => (
        <SectionCard
          title={memoryText.memory_title}
          description={memoryText.memory_intro(orgName)}
          action={
            <>
              {puede && nPending > 0 && <StatusBadge isActive={false} inactiveLabel={memoryText.pending_badge(nPending)} />}
              {copyLink}
            </>
          }
        >
          <div className="space-y-6">
            {role === "investor" && (
              <p className="flex items-start gap-2 text-base text-text-secondary">
                <Info className={`${styles.icon} mt-1`} aria-hidden="true" />
                <span>{memoryText.fund_memory_notice}</span>
              </p>
            )}

            {showConnLine && (
              <div className="flex flex-wrap items-center gap-2 text-base text-text-secondary">
                <span>{connCause !== null && connCause !== "plan_unknown" && nConns > 0 ? memoryText.memory_connections_line_paused(nConns) : memoryText.memory_connections_line(nConns)}</span>
                <ActionLink asChild>
                  <Link to="/settings/conexiones-ia">{memoryText.memory_connections_link}</Link>
                </ActionLink>
              </div>
            )}

            {!puede && c.owner_only_confirms && <p className="text-base text-text-secondary">{memoryText.confirm_not_allowed_state(entity)}</p>}
            {c.has_active_owner === false && <p className="text-base text-text-secondary">{memoryText.memory_no_owner(entity)}</p>}

            {puede && (
              <section className="space-y-3" aria-labelledby="memoria-por-confirmar">
                <h3 id="memoria-por-confirmar" ref={pendingTitleRef} tabIndex={-1} className={`text-base font-medium text-text ${styles.focusable}`}>
                  {memoryText.pending_title}
                </h3>
                {pending.isError && pendingKind !== "confirm_not_allowed" ? (
                  <div className="space-y-2">
                    <p role="alert" className="flex items-start gap-2 text-base text-danger">
                      <AlertCircle className={`${styles.icon} mt-1`} aria-hidden="true" />
                      <span>{readError(memoryErrorKind(pending.error))}</span>
                    </p>
                    <Button size="sm" variant="ghost" onClick={() => void pending.refetch()}>
                      {memoryText.retry}
                    </Button>
                  </div>
                ) : proposals.length === 0 ? (
                  <p className="text-base text-text-secondary">{memoryText.pending_empty}</p>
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
                    {pending.data?.truncated && <p className="text-sm text-text-secondary">{memoryText.pending_truncated}</p>}
                  </div>
                )}
              </section>
            )}

            <section className="space-y-3" aria-labelledby="memoria-en-uso">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="memoria-en-uso" ref={entriesTitleRef} tabIndex={-1} className={`text-base font-medium text-text ${styles.focusable}`}>
                  {memoryText.entries_title}
                </h3>
                <Button size="sm" variant="secondary" onClick={() => setPanel({ kind: "create" })}>
                  {memoryText.write_create}
                </Button>
              </div>
              {inUse.length === 0 && proposals.length === 0 && nPending === 0 && <EmptyState bordered={false} title={memoryText.memory_empty(entity)} />}
              {inUse.length > 0 && (
                <ul className="m-0 flex list-none flex-col gap-3 p-0">
                  {inUse.map((e) => (
                    <li key={e.entry_id}>
                      <EntryRow entry={e} onOpen={() => setDetailId(e.entry_id)} />
                    </li>
                  ))}
                </ul>
              )}
              {entries.data?.truncated && <p className="text-sm text-text-secondary">{memoryText.entries_truncated}</p>}
            </section>

            {c.is_owner && (
              <section className="space-y-3" aria-labelledby="memoria-quien-confirma">
                <h3 id="memoria-quien-confirma" className="text-base font-medium text-text">
                  {memoryText.owner_switch_title}
                </h3>
                <Switch
                  label={memoryText.owner_switch_label}
                  hint={switchBusy ? memoryText.owner_switch_saving : memoryText.owner_switch_help}
                  error={switchError ?? undefined}
                  checked={c.owner_only_confirms}
                  disabled={switchBusy}
                  onCheckedChange={(v) => void onSwitch(v)}
                />
                {reauth?.key === "switch" && <ReauthPanel body={memoryText.reauth_body_switch} />}
              </section>
            )}
          </div>

          {panel?.kind === "create" && (
            <EntryFormDialog
              mode="create"
              initial={panel.initial}
              entries={allEntries}
              entity={entity}
              canConfirm={canConfirmWrite}
              onClose={() => setPanel(null)}
              onSaved={onSaved}
              onOpenExisting={(x) => setPanel({ kind: "edit", entry: x })}
              onNeedLogin={goLogin}
              onAlreadySaved={() => {
                setPanel(null);
                toast.success(memoryText.write_already_saved);
              }}
            />
          )}
          {panel?.kind === "edit" && (
            <EntryFormDialog
              key={panel.entry.entry_id}
              mode="edit"
              entry={panel.entry}
              entries={allEntries}
              entity={entity}
              canConfirm={canConfirmWrite}
              onClose={() => setPanel(null)}
              onSaved={onSaved}
              onOpenExisting={(x) => setPanel({ kind: "edit", entry: x })}
              onNeedLogin={goLogin}
              onAlreadySaved={(x) => {
                setPanel(null);
                toast.success(memoryText.write_already_saved);
                if (x) setDetailId(x.entry_id);
              }}
            />
          )}
          {detailEntry && !panel && (
            <EntryDetailDialog
              entry={detailEntry}
              entries={allEntries}
              canRevert={canConfirmWrite}
              busy={writeM.isPending}
              error={archiveError}
              reauth={archiveReauth || entryReauth}
              reauthBody={entryReauth && !archiveReauth && reauth?.afterDisconnect ? memoryText.revert_after_disconnect_reauth : undefined}
              onClose={() => {
                setDetailId(null);
                setArchiveError(null);
                setArchiveReauth(false);
                setReauth((r) => (r?.key.startsWith("entry:") ? null : r));
              }}
              onEdit={() => setPanel({ kind: "edit", entry: detailEntry })}
              onArchive={() => void doArchive(detailEntry)}
              onRevert={() => void startRevert(detailEntry)}
            />
          )}

          {revertFor?.ai_session && (
            <RevertDialog
              key={revertFor.ai_session}
              entry={revertFor}
              entries={inUse}
              onArchive={(x) => void doArchive(x, "list")}
              archiveBusy={writeM.isPending}
              archiveReauth={revertArchiveReauth}
              count={revertCount}
              truncated={entries.data?.truncated === true}
              connections={conns.isSuccess ? connList : null}
              ctx={ctx}
              onReverted={() => {
                reverted.current = true;
                setDetailId(null);
              }}
              onOpenChange={(open) => {
                if (!open) {
                  setRevertFor(null);
                  if (reverted.current) {
                    reverted.current = false;
                    focusList();
                  }
                  setRevertArchiveReauth(false);
                  // Cierre normal o con éxito: no queda un aviso de reingreso viejo. Si el servidor pide reingreso, onNeedReauth lo vuelve a poner justo después.
                  setReauth((r) => (r?.key.startsWith("entry:") ? null : r));
                }
              }}
              onNeedReauth={(afterDisconnect) => setReauth({ key: `entry:${revertFor.ai_session}`, afterDisconnect })}
            />
          )}
        </SectionCard>
      )}
    </AnchorBlock>
  );
}

/** Fila = tarjeta interactiva del catálogo: toda la fila abre el detalle. Título, dos líneas del texto y fecha o autor de la edición. */
function EntryRow({ entry: e, onOpen }: { entry: MemoryEntry; onOpen: () => void }) {
  const title = safeOrNull(e.title);
  const text = safeOrNull(e.text);
  // Solo `actualizado_at`: `fecha` es la fecha del dato (p. ej. de una decisión), no la de la última actualización.
  const day = formatMemoryDate(e.updated_at);
  const author = safeOrNull(e.author_name);
  const edited = e.edited_by_person === true;
  // El nombre accesible es solo el título; tipo, texto y "Editada por" van como descripción (no tapan el nombre de la fila).
  const uid = useId();
  const ids = { title: `${uid}-t`, type: `${uid}-k`, text: `${uid}-x`, meta: `${uid}-m` };
  const describedBy = [ids.type, text ? ids.text : null, edited || day ? ids.meta : null].filter(Boolean).join(" ");
  return (
    <InteractiveCard
      onClick={onOpen}
      data-entry-id={e.entry_id}
      data-entry-open={e.entry_id}
      aria-labelledby={title ? ids.title : undefined}
      aria-describedby={describedBy}
    >
      <span className="flex w-full min-w-0 items-center gap-3">
        <span className="flex min-w-0 flex-1 flex-col gap-2">
          <span id={ids.type} className="flex">
            <Badge variant="neutral">{typeLabel(e.type)}</Badge>
          </span>
          {title && (
            <span id={ids.title} dir="auto" className={`block text-base font-medium text-text ${styles.plain}`}>
              {title}
            </span>
          )}
          {text && (
            <span id={ids.text} dir="auto" className={`block text-base text-text ${styles.plain} ${styles.clamp}`}>
              {text}
            </span>
          )}
          {(edited || day) && (
            <span id={ids.meta} className="block text-sm text-text-secondary">
              {edited ? <Marked text={memoryText.entry_row_edited(author, day, markThirdParty)} /> : memoryText.entry_row_updated(day as string)}
            </span>
          )}
        </span>
        <ChevronRight className={styles.icon} aria-hidden="true" />
      </span>
    </InteractiveCard>
  );
}
