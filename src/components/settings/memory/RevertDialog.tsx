import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ActionLink, Checkbox } from "@/components/ds";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { useRevertConnection, useRevokeConnection } from "@/hooks/useMemoria";
import { fetchConnections, fetchCountPending, loginUrlFor, memoriaErrorKind, type MemoryEntry, type McpConnection } from "@/lib/memoria";
import { formatMemoryDate, safeOrNull } from "@/lib/memoriaFormat";
import { markThirdParty, memoriaText, type PideContext } from "@/lib/memoriaText";
import { Marked } from "./Marked";
import { revertToastText } from "./memoryLogic";

/**
 * Deshacer todo lo de una conexión de IA (sección 4.5): una sola acción, con una casilla para desconectar también
 * cuando la conexión es propia y activa. La sesión se vuelve a comprobar antes de cualquier escritura.
 */
export function RevertDialog({
  entry,
  count,
  truncated,
  connections,
  ctx,
  onOpenChange,
  onNeedReauth,
}: {
  entry: MemoryEntry;
  /** Entradas en uso de esta conexión que se ven en la lista. */
  count: number;
  truncated: boolean;
  /** `null` si `mcp-connections-list` falló: no hay casilla ni enlace. */
  connections: McpConnection[] | null;
  ctx: PideContext;
  onOpenChange: (open: boolean) => void;
  /** La sesión ya no es reciente: se cierra el diálogo y el panel aparece en la fila. */
  onNeedReauth: (afterDisconnect: boolean) => void;
}) {
  const navigate = useNavigate();
  const revoke = useRevokeConnection();
  const revert = useRevertConnection();
  const sesion = entry.sesion_ia ?? "";
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<"disconnecting" | "reverting" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [revoked, setRevoked] = useState(false);
  const [gone, setGone] = useState(false);

  const own = !revoked && !gone ? connections?.find((c) => c.id === sesion) ?? null : null;
  const withDisconnect = checked && !!own;
  const nombre = safeOrNull(entry.autor_nombre);
  const goLogin = () => navigate(loginUrlFor("/settings/memoria"));

  const run = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    let didRevoke = revoked;
    try {
      // N2: se vuelve a leer la sesión antes de cualquier escritura.
      try {
        const state = await fetchCountPending();
        if (!state.sesion_reciente) {
          onOpenChange(false);
          onNeedReauth(didRevoke);
          return;
        }
      } catch (e) {
        if (memoriaErrorKind(e) === "login") return goLogin();
        setError(memoriaText.generic_action_error);
        return;
      }

      if (withDisconnect && !didRevoke) {
        setStep("disconnecting");
        try {
          await revoke.mutateAsync(sesion);
          didRevoke = true;
          setRevoked(true);
        } catch (e) {
          const kind = memoriaErrorKind(e);
          if (kind === "login") return goLogin();
          if (kind === "connection_not_available") {
            // No significa "ya estaba desconectada": se decide por la lista.
            const fresh = await fetchConnections().catch(() => null);
            if (fresh && !fresh.connections.some((c) => c.id === sesion)) {
              setGone(true);
              setNotice(memoriaText.revert_not_in_list);
              return;
            }
          }
          setError(memoriaText.revert_disconnect_failed);
          return;
        }
      }

      setStep("reverting");
      try {
        const result = await revert.mutateAsync(sesion);
        toast.success(revertToastText(result, ctx.entidad, didRevoke));
        onOpenChange(false);
      } catch (e) {
        const kind = memoriaErrorKind(e);
        if (kind === "login") return goLogin();
        if (kind === "reauth_required") {
          onOpenChange(false);
          onNeedReauth(didRevoke);
          return;
        }
        if (kind === "revert_rate_limit") setError(memoriaText.revert_rate_limit);
        else setError(didRevoke ? memoriaText.revert_after_disconnect_failed : memoriaText.generic_action_error);
      }
    } finally {
      setBusy(false);
      setStep(null);
    }
  };

  const stepText = step === "disconnecting" ? memoriaText.revert_step_disconnecting : step === "reverting" ? memoriaText.revert_step_reverting : "";
  const otherLine = !own && !revoked && !gone && entry.conexion ? (nombre ? memoriaText.revert_other_hint(nombre, markThirdParty) : memoriaText.revert_other_gone_hint(ctx.entidad)) : null;

  return (
    <ConfirmationDialog
      open
      onOpenChange={onOpenChange}
      variant="destructive"
      title={<Marked text={memoriaText.revert_confirm_title(nombre, markThirdParty)} />}
      description={memoriaText.revert_confirm_body(count, truncated, ctx)}
      confirmLabel={memoriaText.revert_confirm_action(count, truncated, withDisconnect)}
      cancelLabel={memoriaText.revert_cancel}
      busy={busy}
      busyLabel={stepText || memoriaText.revert_step_reverting}
      onConfirm={() => void run()}
    >
      <div className="space-y-3 text-base text-text">
        {own && (
          <div className="space-y-2">
            <Checkbox
              label={memoriaText.revert_disconnect_checkbox(formatMemoryDate(own.creada) ?? memoriaText.date_unknown)}
              checked={checked}
              onCheckedChange={(v) => setChecked(v === true)}
              disabled={busy}
              hint={memoriaText.revert_disconnect_chat_note}
            />
            <ActionLink asChild>
              <Link to="/settings/conexiones-ia" onClick={() => onOpenChange(false)}>
                {memoriaText.revert_go_to_connections}
              </Link>
            </ActionLink>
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
