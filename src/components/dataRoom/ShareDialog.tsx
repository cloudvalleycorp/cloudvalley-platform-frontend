import { useEffect, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import { FormDialog } from "@/components/FormDialog";
import { Link } from "react-router-dom";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { ActionLink, Button, Switch, TextField } from "@/components/ds";
import styles from "@/components/dataRoom/dataRoom.module.css";
import iconStyles from "@/styles/icon.module.css";
import { LoadingState } from "@/components/LoadingState";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { LIST_CONNECTIONS_URL, type Connection } from "@/lib/connections";
import { toDateInputValue } from "@/lib/dateInput";
import { useResourceShares, type ResourceType } from "@/hooks/useResourceShares";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyId: string | null;
  resourceType: ResourceType;
  resourceId: string;
  resourceName: string;
  /** Solo documentos: is_public no existe a nivel carpeta (ver backend). */
  isPublic?: boolean;
  onTogglePublic?: (next: boolean) => void;
  /** Solo documentos: ya se ve por una carpeta compartida (shared_via_folder). Quitar el acceso aquí no lo oculta. */
  sharedViaFolder?: boolean;
};

function toIsoEndOfDay(dateStr: string): string | null {
  if (!dateStr) return null;
  return new Date(`${dateStr}T23:59:59`).toISOString();
}

const todayInputValue = () => toDateInputValue(new Date().toISOString());

type PendingConfirm = { kind: "public" } | { kind: "connection"; connection: Connection };

/** Compartir un documento o carpeta con un fondo puntual, con vencimiento opcional — además del atajo "compartido con todos los conectados" (solo documentos, is_public). */
export function ShareDialog({ open, onOpenChange, companyId, resourceType, resourceId, resourceName, isPublic, onTogglePublic, sharedViaFolder }: Props) {
  const [connections, setConnections] = useState<Connection[]>([]);
  // Arranca en true cuando hay organización: así no aparece "Todavía no tienes ninguno activo" antes de que empiece la carga.
  const [loadingConnections, setLoadingConnections] = useState(!!companyId);
  const [connectionsFailed, setConnectionsFailed] = useState(false);
  const { shares, loading, isError, errorStatus, sharingId, load, isShared, shareWith, unshareWith } = useResourceShares(companyId, resourceType);
  useUnauthorizedRedirect(errorStatus);
  const [draftExpiry, setDraftExpiry] = useState<Record<string, string>>({});
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [rowError, setRowError] = useState<{ connectionId: string; message: string } | null>(null);
  const rowErrorRef = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => {
    if (rowError) rowErrorRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [rowError]);
  // Un documento puede seguir a la vista de un fondo por su carpeta o por "todos los fondos": quitar el acceso directo no lo oculta.
  const stillVisibleAfterUnshare = resourceType === "document" && (!!sharedViaFolder || !!isPublic);

  const runShare = async (connection: Connection, expiresAt: string | null) => {
    setRowError(null);
    const result = await shareWith(resourceId, connection, expiresAt);
    if (result.ok === true) return true;
    // Sin strictNullChecks `if (result.ok)` no estrecha la unión: se compara de forma explícita.
    if (result.error) setRowError({ connectionId: connection.connection_id, message: result.error });
    return false;
  };

  const loadConnections = () => {
    setLoadingConnections(true);
    setConnectionsFailed(false);
    fetch(LIST_CONNECTIONS_URL, { credentials: "include" })
      .then((res) => {
        if (!res.ok) throw new Error("connections");
        return res.json();
      })
      .then((data) => {
        const list: Connection[] = Array.isArray(data?.connections) ? data.connections : [];
        setConnections(list.filter((c) => c.status === "connected"));
      })
      .catch(() => {
        setConnections([]);
        setConnectionsFailed(true);
      })
      .finally(() => setLoadingConnections(false));
  };

  useEffect(() => {
    if (!open || !companyId) return;
    load(resourceId);
    loadConnections();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, companyId, resourceId]);

  const shareFor = (connectionId: string) => shares.find((s) => s.connection_id === connectionId && !s.is_expired);

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="regular"
      title={<span className={styles.modalTitle}>{`Compartir "${resourceName}"`}</span>}
      description={
        resourceType === "folder"
          ? "Compartir una carpeta comparte automáticamente todo lo que tiene adentro, incluidas las subcarpetas. Compartir se aplica al instante. El vencimiento se guarda con su botón."
          : "Elige con qué fondos conectados compartir este documento. Compartir se aplica al instante. El vencimiento se guarda con su botón."
      }
      footer={
        <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
          Cerrar
        </Button>
      }
    >
      {resourceType === "document" && sharedViaFolder && !isPublic && (
        <p className={styles.help}>Los fondos con acceso a su carpeta ya ven este documento. Para que dejen de verlo, deja de compartir la carpeta: se ocultan también los demás documentos que contiene.</p>
      )}

      {resourceType === "document" && onTogglePublic && (
        <Switch
          className={styles.sharePublic}
          label="Todos los fondos conectados"
          hint="Incluye automáticamente a los que se conecten después."
          checked={!!isPublic}
          onCheckedChange={(next) => (next ? onTogglePublic(next) : setPendingConfirm({ kind: "public" }))}
          aria-label="Compartir con todos los fondos conectados"
        />
      )}

      <div>
        <h3 className={styles.sectionLabel}>Compartir con un fondo en particular</h3>
        {isPublic && (
          <p className={styles.help}>
            Ya es visible para todos los fondos conectados. Compartirlo aquí con uno en particular (o ponerle
            vencimiento) no cambia nada mientras "Todos los fondos conectados" siga activo arriba.
          </p>
        )}
        {loadingConnections || loading ? (
          <LoadingState />
        ) : isError ? (
          errorStatus === 401 ? null : <LoadError what="con quién está compartido" status={errorStatus} onRetry={() => load(resourceId)} bordered={false} />
        ) : connectionsFailed ? (
          <LoadError what="tus conexiones" onRetry={loadConnections} bordered={false} />
        ) : connections.length === 0 ? (
          <p className={styles.help}>
            Aquí vas a ver los fondos conectados con tu startup, para elegir con cuál compartir. Todavía no tienes ninguno activo.{" "}
            <ActionLink asChild>
              <Link to="/conexiones">Abrir Conexiones</Link>
            </ActionLink>
          </p>
        ) : (
          <div className={styles.shareRows}>
            {connections.map((c) => {
              const active = isShared(c.connection_id);
              const share = shareFor(c.connection_id);
              const savedExpiry = toDateInputValue(share?.expires_at ?? null);
              const draftValue = draftExpiry[c.connection_id] ?? savedExpiry;
              const expiryChanged = draftValue !== savedExpiry;
              return (
                <div key={c.connection_id} className={styles.shareRow}>
                  <Switch
                    label={c.counterpart_name}
                    checked={active}
                    disabled={sharingId === c.connection_id}
                    aria-label={`Compartir con ${c.counterpart_name}`}
                    onCheckedChange={(checked) => {
                      if (checked) {
                        const expiry = toIsoEndOfDay(draftExpiry[c.connection_id] ?? "");
                        void runShare(c, expiry);
                      } else if (resourceType === "folder") {
                        setPendingConfirm({ kind: "connection", connection: c });
                      } else {
                        setRowError(null);
                        void unshareWith(resourceId, c, { stillVisible: stillVisibleAfterUnshare });
                      }
                    }}
                  />
                  {active && (
                    <>
                      <TextField
                        label="Vence"
                        hint="Si lo dejas vacío, no vence."
                        type="date"
                        min={todayInputValue()}
                        disabled={sharingId === c.connection_id}
                        value={draftExpiry[c.connection_id] ?? savedExpiry}
                        onChange={(e) => {
                          const next = e.target.value;
                          setDraftExpiry((prev) => ({ ...prev, [c.connection_id]: next }));
                        }}
                      />
                      {expiryChanged && (
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={sharingId === c.connection_id}
                          onClick={async () => {
                            const saved = await runShare(c, toIsoEndOfDay(draftValue));
                            if (!saved) return; // si falló, la fecha escrita queda en el campo para corregirla
                            setDraftExpiry((prev) => {
                              const { [c.connection_id]: _saved, ...rest } = prev;
                              return rest;
                            });
                          }}
                        >
                          Guardar vencimiento
                        </Button>
                      )}
                    </>
                  )}
                  {rowError?.connectionId === c.connection_id && (
                    <p ref={rowErrorRef} role="alert" className="flex items-start gap-2 text-base text-danger">
                      <AlertCircle className={`${iconStyles.icon} mt-1`} aria-hidden="true" />
                      <span>{rowError.message}</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <ConfirmationDialog
        open={pendingConfirm !== null}
        onOpenChange={(next) => !next && setPendingConfirm(null)}
        variant="destructive"
        title={pendingConfirm?.kind === "public" ? "¿Dejar de compartir con todos los fondos conectados?" : `¿Dejar de compartir con ${pendingConfirm?.connection.counterpart_name ?? "este fondo"}?`}
        description={
          pendingConfirm?.kind === "public"
            ? "Todos los fondos conectados, incluidos los que se conecten después, dejarán de ver este documento, salvo los que lo vean por una carpeta o porque lo compartiste con ellos."
            : "Dejará de ver esta carpeta, sus subcarpetas y todos los documentos que contienen, salvo los que vea por otra vía."
        }
        confirmLabel="Dejar de compartir"
        onConfirm={() => {
          const target = pendingConfirm;
          setPendingConfirm(null);
          if (target?.kind === "public") onTogglePublic?.(false);
          else if (target?.kind === "connection") void unshareWith(resourceId, target.connection);
        }}
      />
    </FormDialog>
  );
}
