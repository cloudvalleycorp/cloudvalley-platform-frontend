import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ds";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { LoadingState } from "@/components/LoadingState";
import { formatAmount } from "@/lib/formatAmount";
import type { NumberFormat } from "@/lib/companySettings";
import { getRecordHistory, undoRecordChange, formatWhen, type HistoryEntry } from "@/lib/recordHistory";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId: string;
  recordId: string;
  /** Cómo se nombra el valor en las frases ("CAC de oct 2026"). */
  label: string;
  numberFormat: NumberFormat | null;
  valueType?: string | null;
  currency?: string | null;
  /** Huso de la empresa; sin configurar se usa el del navegador. */
  timezone: string | null;
  /** Solo el dueño o un admin deshace; el backend es la autoridad. */
  canUndo: boolean;
  /** Un miembro con permiso solo deshace sus propias correcciones: id de quien mira. Sin él (dueño/admin) se deshace cualquiera. */
  undoOnlyBy?: string | null;
  /** Nombre del miembro a partir de su id; null si no se pudo resolver. Nunca se muestra un id. */
  memberName: (userId: string | null) => string | null;
  /** Nombres de las métricas calculadas que usan este valor (se recalculan al deshacer). Sin saberlo, no se pasa y no se dice nada. */
  affectedMetrics?: string[];
  /** Vuelve a pedir los valores al servidor; false si falló. */
  onUndone: () => Promise<boolean>;
};

const ACTION_LABEL: Record<HistoryEntry["action"], string> = { update: "Corregido", delete: "Eliminado", undo: "Deshecho", unknown: "Cambio" };
const FALLBACK_NAME = "Un miembro del equipo";
const NO_OWNER_REASON = "Solo el dueño puede deshacer";

export function RecordHistoryDialog({
  open,
  onOpenChange,
  companyId,
  recordId,
  label,
  numberFormat,
  valueType,
  currency,
  timezone,
  canUndo,
  undoOnlyBy,
  memberName,
  affectedMetrics,
  onUndone,
}: Props) {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [undoError, setUndoError] = useState<{ message: string; stale: boolean } | null>(null);
  const [result, setResult] = useState<string | null>(null);
  // Error de una recarga posterior a un deshacer: se muestra aparte y no pisa el resultado.
  const [reloadError, setReloadError] = useState<string | null>(null);
  const runRef = useRef(0);
  const busyRef = useRef(false);

  const fmt = useCallback((v: number) => formatAmount(v, { numberFormat, valueType, currency }), [numberFormat, valueType, currency]);

  // quiet = recarga después de un deshacer: mantiene la lista y el resultado a la vista y, si falla, avisa aparte.
  const load = useCallback(async (quiet = false) => {
    const run = ++runRef.current;
    setLoadError(null);
    setReloadError(null);
    if (!quiet) setEntries(null);
    try {
      const list = await getRecordHistory(companyId, recordId);
      if (run === runRef.current) setEntries(list);
    } catch (err) {
      if (run !== runRef.current) return;
      const message = err instanceof Error ? err.message : "No pudimos cargar el historial. Prueba de nuevo en un momento.";
      if (quiet) setReloadError(message);
      else setLoadError(message);
    }
  }, [companyId, recordId]);

  useEffect(() => {
    if (!open) return;
    setConfirming(false);
    setUndoError(null);
    setResult(null);
    void load();
    return () => {
      runRef.current += 1;
    };
  }, [open, load]);

  const latest = entries && entries.length > 0 ? entries[0] : null;
  // Un deshacer no se deshace: solo la última entrada de tipo corrección o borrado.
  const undoable = latest && (latest.action === "update" || latest.action === "delete") && latest.previous_value !== null ? latest : null;
  const restoreText = undoable ? fmt(undoable.previous_value as number) : "";

  const confirmUndo = async () => {
    if (!undoable || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setUndoError(null);
    try {
      await undoRecordChange(companyId, undoable.audit_id);
    } catch (err) {
      busyRef.current = false;
      setBusy(false);
      setConfirming(false);
      const status = (err as { status?: number | null }).status;
      setUndoError({ message: err instanceof Error ? err.message : "No pudimos deshacer el cambio. Prueba de nuevo.", stale: status === 409 || status === 404 });
      return;
    }
    // El servidor ya confirmó: recién ahora se recarga el valor y se informa el resultado.
    const refreshed = await onUndone();
    busyRef.current = false;
    setBusy(false);
    setConfirming(false);
    setResult(
      refreshed
        ? `Volviste el ${label} a ${restoreText}.`
        : "Se deshizo en el servidor, pero no pudimos actualizar la pantalla. Recarga la página para ver el valor.",
    );
    await load(true);
  };

  const reloadAll = async () => {
    setUndoError(null);
    await onUndone();
    await load();
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
        <DialogContent className="max-sm:left-0 max-sm:top-0 max-sm:h-dvh max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:overflow-y-auto sm:max-h-dialog sm:overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{`Historial de ${label}`}</DialogTitle>
            <DialogDescription>Cada cambio de este valor, del más nuevo al más viejo.</DialogDescription>
          </DialogHeader>

          {loadError ? (
            <div role="alert" className="rounded-btn border border-border bg-surface-sidebar p-3">
              <p className="text-base">{loadError}</p>
              <Button type="button" variant="secondary" size="sm" className="mt-2" onClick={() => void load()}>
                Reintentar
              </Button>
            </div>
          ) : entries === null ? (
            <LoadingState variant="inline" label="Cargando el historial…" />
          ) : entries.length === 0 ? (
            <div className="space-y-1 text-base text-text-secondary">
              <p>Este valor no tiene cambios</p>
              <p>Aquí verás cada corrección, quién la hizo y cuándo.</p>
            </div>
          ) : (
            <ol className="divide-y divide-border">
              {entries.map((e) => {
                const who = memberName(e.by_user_id) ?? FALLBACK_NAME;
                const when = formatWhen(e.at, timezone, true);
                return (
                  <li key={e.audit_id} className="py-3 first:pt-0">
                    <h3 className="text-base font-medium">{ACTION_LABEL[e.action]}</h3>
                    <p className="text-xs text-text-secondary">
                      {`Por ${who}`}
                      {when ? (
                        <>
                          {", "}
                          <time dateTime={e.at}>{when}</time>
                        </>
                      ) : null}
                    </p>
                    <p className="mt-1 text-base">{`Antes: ${e.previous_value === null ? "Sin dato" : fmt(e.previous_value)}`}</p>
                    <p className="text-base">{`Después: ${e.new_value === null ? "Sin valor" : fmt(e.new_value)}`}</p>
                    {e.reason && <p className="text-xs text-text-secondary">{`Motivo: ${e.reason}`}</p>}
                  </li>
                );
              })}
            </ol>
          )}

          {undoable && (() => {
            const notMine = canUndo && undoOnlyBy != null && undoable.by_user_id !== undoOnlyBy;
            const allowed = canUndo && !notMine;
            return (
              <div className="flex flex-col gap-1">
                <Button type="button" variant="secondary" className="self-start" disabled={!allowed || busy} onClick={() => setConfirming(true)}>
                  Deshacer
                </Button>
                {!canUndo && <p className="text-xs text-text-secondary">{NO_OWNER_REASON}</p>}
                {notMine && <p className="text-xs text-text-secondary">Solo puedes deshacer tus propias correcciones.</p>}
              </div>
            );
          })()}

          {undoError && (
            <div role="alert" className="rounded-btn border border-border bg-surface-sidebar p-3">
              <p className="text-base">{undoError.message}</p>
              {undoError.stale && (
                <Button type="button" variant="secondary" size="sm" className="mt-2" onClick={() => void reloadAll()}>
                  Recargar
                </Button>
              )}
            </div>
          )}
          {reloadError && (
            <div role="alert" className="rounded-btn border border-border bg-surface-sidebar p-3">
              <p className="text-base">{`No pudimos actualizar el historial. ${reloadError}`}</p>
              <Button type="button" variant="secondary" size="sm" className="mt-2" onClick={() => void load(true)}>
                Reintentar
              </Button>
            </div>
          )}
          {result && (
            <p role="status" className="text-base text-success">
              {result}
            </p>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmationDialog
        open={confirming}
        onOpenChange={(o) => !busy && setConfirming(o)}
        title={`Deshacer el último cambio de ${label}`}
        description={`Vuelves el ${label} a ${restoreText}.${affectedMetrics && affectedMetrics.length > 0 ? ` Se recalculan ${affectedMetrics.length === 1 ? "la métrica" : "las métricas"} ${affectedMetrics.join(", ")}.` : ""} Los reportes ya compartidos no cambian.`}
        confirmLabel="Volver al valor anterior"
        busy={busy}
        onConfirm={() => void confirmUndo()}
      />
    </>
  );
}
