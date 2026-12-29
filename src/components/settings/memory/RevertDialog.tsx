import { useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ActionLink, Button, CardRow, CardRows, Checkbox, ThirdPartyText } from "@/components/ds";
import { FormDialog } from "@/components/FormDialog";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { useRevertConnection, useRevokeConnection } from "@/hooks/useMemory";
import { fetchConnections, fetchCountPending, fetchListEntries, loginUrlFor, memoryErrorKind, type MemoryEntry, type McpConnection } from "@/lib/memory";
import { formatMemoryDate, safeOrNull, safeText } from "@/lib/memoryFormat";
import { markThirdParty, memoryText, type AskContext } from "@/lib/memoryText";
import { Marked } from "./Marked";
import { focusReauthPanel, ReauthPanel } from "./ReauthPanel";
import styles from "./memory.module.css";
import { connectionRevertState, connectionName, revertToastText } from "./memoryLogic";

/**
 * Deshacer todo lo de una conexión de IA (sección 4.5): una sola acción, con una casilla para desconectar también
 * cuando la conexión es propia y activa. La sesión se vuelve a comprobar antes de cualquier escritura.
 */
export function RevertDialog({
  entry,
  entries,
  onArchive,
  archiveBusy,
  archiveReauth = false,
  count,
  truncated,
  connections,
  ctx,
  onOpenChange,
  onNeedReauth,
  onReverted,
}: {
  entry: MemoryEntry;
  /** Entradas en uso, para listar las que quedaron editadas por una persona (cada una con Archivar). */
  entries: MemoryEntry[];
  /** Mismo camino que archivar desde el detalle: sin diálogo, con aviso "Deshacer". */
  onArchive: (entry: MemoryEntry) => void;
  archiveBusy: boolean;
  /** El servidor pidió entrar de nuevo al archivar una fila desde este diálogo. */
  archiveReauth?: boolean;
  /** Entradas en uso de esta conexión que se ven en la lista y no editó una persona (las que sí se deshacen). */
  count: number;
  truncated: boolean;
  /** `null` si `mcp-connections-list` falló: no hay casilla ni enlace. */
  connections: McpConnection[] | null;
  ctx: AskContext;
  onOpenChange: (open: boolean) => void;
  /** La sesión ya no es reciente: se cierra el diálogo y el panel aparece en la fila. */
  onNeedReauth: (afterDisconnect: boolean) => void;
  /** El servidor ya deshizo lo de esta conexión: el detalle de la entrada que quedó detrás ya no es fiable y se cierra. */
  onReverted?: () => void;
}) {
  const navigate = useNavigate();
  const revoke = useRevokeConnection();
  const revert = useRevertConnection();
  const session = entry.ai_session ?? "";
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<"disconnecting" | "reverting" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [revoked, setRevoked] = useState(false);
  const [gone, setGone] = useState(false);
  const [result, setResult] = useState<{ text: string; ids: string[]; truncated: boolean } | null>(null);

  const own = !revoked && !gone ? connections?.find((c) => c.id === session) ?? null : null;
  const withDisconnect = checked && !!own;
  const { edited: editedRows, allEdited } = connectionRevertState(entries, session, truncated);
  // Si el diálogo se abrió con todo editado y se archivó la última fila, no pasa a ser una confirmación destructiva.
  const openedAllEdited = useRef(allEdited);
  // Quien conectó la IA sale SOLO de `conexion.persona_nombre`: `autor_nombre` es quien anotó o editó la versión vigente.
  // La conexión puede venir en otra entrada de la misma IA: se toma la primera que la traiga.
  const connection = entries.find((x) => x.ai_session === session && x.connection)?.connection ?? entry.connection;
  const person = connectionName(entries, session) ?? safeOrNull(entry.connection?.person_name);
  const client = connection ? safeOrNull(connection.client) : null;
  const goLogin = () => navigate(loginUrlFor("/settings/memoria"));

  // Conexión propia revocada o ya fuera de la lista: no se dice que "sigue conectada".
  const ownRevoked = revoked || gone;

  const run = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    let didRevoke = revoked;
    try {
      // N2: se vuelve a leer la sesión antes de cualquier escritura.
      try {
        const state = await fetchCountPending();
        if (!state.recent_session) {
          onOpenChange(false);
          onNeedReauth(didRevoke);
          return;
        }
      } catch (e) {
        if (memoryErrorKind(e) === "login") return goLogin();
        setError(memoryText.generic_action_error);
        return;
      }

      if (withDisconnect && !didRevoke) {
        setStep("disconnecting");
        try {
          await revoke.mutateAsync(session);
          didRevoke = true;
          setRevoked(true);
        } catch (e) {
          const kind = memoryErrorKind(e);
          if (kind === "login") return goLogin();
          if (kind === "connection_not_available") {
            // No significa "ya estaba desconectada": se decide por la lista.
            const fresh = await fetchConnections().catch(() => null);
            if (fresh && !fresh.connections.some((c) => c.id === session)) {
              setGone(true);
              setNotice(memoryText.revert_not_in_list);
              return;
            }
          }
          setError(memoryText.revert_disconnect_failed);
          return;
        }
      }

      setStep("reverting");
      try {
        const r = await revert.mutateAsync(session);
        onReverted?.();
        const hadEdited = (r.skipped_by_person ?? 0) > 0 || editedRows.length > 0;
        if (hadEdited) {
          // H2: se vuelve a listar la conexión y el resultado se muestra aquí, con "Archivar" por fila.
          try {
            const fresh = await fetchListEntries();
            const ids = fresh.entries.filter((x) => x.state === "in_use" && x.ai_session === session && x.edited_by_person === true).map((x) => x.entry_id);
            if (ids.length > 0) {
              setResult({ text: revertToastText(r, ctx.entity, didRevoke, false), ids, truncated: fresh.truncated === true });
              return;
            }
            // Nunca se cierra en silencio: si no hay mensaje de lo hecho, se dice qué pasó con lo omitido o que no había nada.
            const por = r.skipped_by_person ?? 0;
            const t = revertToastText(r, ctx.entity, didRevoke, false) || (por > 0 ? memoryText.revert_omitted_by_person(por) : memoryText.revert_nothing);
            toast.success(t);
            onOpenChange(false);
            return;
          } catch (e) {
            if (memoryErrorKind(e) === "login") return goLogin();
            // Sin la lista no se puede mostrar cuáles son: queda el aviso con el contador del servidor.
          }
        }
        const por = r.skipped_by_person ?? 0;
        toast.success(revertToastText(r, ctx.entity, didRevoke) || (por > 0 ? memoryText.revert_omitted_by_person(por) : memoryText.revert_nothing));
        onOpenChange(false);
      } catch (e) {
        const kind = memoryErrorKind(e);
        if (kind === "login") return goLogin();
        if (kind === "reauth_required") {
          onOpenChange(false);
          onNeedReauth(didRevoke);
          return;
        }
        if (kind === "revert_rate_limit") setError(memoryText.revert_rate_limit);
        else if (kind === "write_limit") setError(memoryText.write_limit_plain);
        else setError(didRevoke ? memoryText.revert_after_disconnect_failed : memoryText.generic_action_error);
      }
    } finally {
      setBusy(false);
      setStep(null);
    }
  };

  const stepText = step === "disconnecting" ? memoryText.revert_step_disconnecting : step === "reverting" ? memoryText.revert_step_reverting : "";
  const otherLine = connections !== null && !own && !ownRevoked && connection ? memoryText.revert_other_hint : null;
  const connectionsLink = own ? (
    <ActionLink asChild>
      <Link to="/settings/conexiones-ia" onClick={() => onOpenChange(false)}>
        {memoryText.revert_go_to_connections}
      </Link>
    </ActionLink>
  ) : null;
  const reauthPanel = archiveReauth ? <ReauthPanel /> : null;
  // Foco inicial de los resultados: el título, no la primera acción (son "Archivar", que cambia datos: un Enter archivaría).
  const titleRef = useRef<HTMLSpanElement>(null);
  const focusTitle = (ev: Event) => {
    ev.preventDefault();
    titleRef.current?.focus();
  };
  const focusableTitle = (t: ReactNode) => (
    <span ref={titleRef} tabIndex={-1} className={styles.focusable}>
      {t}
    </span>
  );

  const rowsList = (rows: MemoryEntry[]) => (
    <CardRows>
      {rows.map((x) => {
        const t = safeOrNull(x.title) ?? memoryText.type_unknown;
        return (
          <CardRow key={x.entry_id} className="justify-between">
            <span className="min-w-0 space-y-1">
              <span dir="auto" className="block break-words text-base font-medium text-text">
                {t}
              </span>
              <span className="block text-sm text-text-secondary">
                <Marked text={memoryText.entry_edited_by(safeOrNull(x.author_name), markThirdParty)} />
              </span>
            </span>
            <Button size="sm" variant="danger" aria-label={`${memoryText.revert_archive_row}: ${t}`} disabled={archiveBusy} onClick={() => onArchive(x)}>
              {memoryText.revert_archive_row}
            </Button>
          </CardRow>
        );
      })}
    </CardRows>
  );

  if (result) {
    const rows = entries.filter((x) => result.ids.includes(x.entry_id) && x.state === "in_use");
    return (
      <FormDialog
        open
        onOpenChange={onOpenChange}
        size="regular"
        onOpenAutoFocus={focusTitle}
        title={focusableTitle(rows.length > 0 ? memoryText.revert_result_title : memoryText.revert_nothing_left_title)}
        footer={
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {memoryText.revert_close}
          </Button>
        }
      >
        <div className="space-y-3 text-base text-text" role="status">
          {result.text && <p>{result.text}</p>}
          {rows.length > 0 ? <p className="text-text-secondary">{memoryText.revert_result_kept(rows.length, result.truncated)}</p> : <p className="text-text-secondary">{memoryText.revert_nothing_left}</p>}
        </div>
        {rows.length > 0 && rowsList(rows)}
        {reauthPanel}
      </FormDialog>
    );
  }

  const clientBox = client ? <ThirdPartyText label={memoryText.revert_client_label} text={memoryText.revert_client_line(client)} /> : null;

  if (openedAllEdited.current && !allEdited && count === 0 && !truncated) {
    return (
      <FormDialog
        open
        onOpenChange={onOpenChange}
        size="regular"
        title={memoryText.revert_nothing_left_title}
        footer={
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {memoryText.revert_close}
          </Button>
        }
      >
        <p role="status" className="text-base text-text">
          {memoryText.revert_nothing_left}
        </p>
      </FormDialog>
    );
  }

  // Todo lo de esta IA lo editó una persona: no hay nada que deshacer en lote. Solo Cerrar y Archivar por fila, sin reingreso.
  if (allEdited) {
    return (
      <FormDialog
        open
        onOpenChange={onOpenChange}
        size="regular"
        onOpenAutoFocus={focusTitle}
        title={focusableTitle(
          <span className="block text-balance">
            <Marked text={memoryText.revert_all_edited_title(person, markThirdParty)} />
          </span>,
        )}
        description={memoryText.revert_all_edited_body}
        footer={
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {memoryText.revert_close}
          </Button>
        }
      >
        {clientBox}
        {rowsList(editedRows)}
        {reauthPanel}
        {connectionsLink}
        {otherLine && (
          <p className="text-text-secondary">
            <Marked text={otherLine} />
          </p>
        )}
      </FormDialog>
    );
  }

  return (
    <ConfirmationDialog
      open
      onOpenChange={onOpenChange}
      variant="destructive"
      title={
        // `text-balance`: si el título baja de línea, el corte reparte las palabras y el nombre no queda partido ni solo en la segunda línea.
        <span className="block text-balance">
          <Marked text={memoryText.revert_confirm_title(person, markThirdParty)} />
        </span>
      }
      description={memoryText.revert_confirm_body(count, truncated, ctx)}
      confirmLabel={count === 0 ? memoryText.revert_unknown_count_action : memoryText.revert_confirm_action(count, truncated, withDisconnect)}
      cancelLabel={memoryText.revert_cancel}
      // Si el servidor pidió reingreso, el panel ya está montado detrás: se le devuelve scroll y foco en vez de al disparador "Deshacer todo…".
      onCloseAutoFocus={(ev) => {
        if (focusReauthPanel()) ev.preventDefault();
      }}
      busy={busy}
      busyLabel={stepText || memoryText.revert_step_reverting}
      onConfirm={() => void run()}
    >
      <div className="space-y-3 text-base text-text">
        {clientBox}
        {own && (
          <div className="space-y-2">
            <Checkbox
              label={memoryText.revert_disconnect_checkbox(formatMemoryDate(own.created) ?? memoryText.date_unknown)}
              checked={checked}
              onCheckedChange={(v) => setChecked(v === true)}
              disabled={busy}
              hint={memoryText.revert_disconnect_chat_note}
            />
            {connectionsLink}
          </div>
        )}
        {otherLine && <p className="text-text-secondary">
            <Marked text={otherLine} />
          </p>}
        {notice && <p className="text-text-secondary">{notice}</p>}
        <p aria-live="polite" className="text-text-secondary">
          {stepText}
        </p>
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
      </div>
    </ConfirmationDialog>
  );
}
