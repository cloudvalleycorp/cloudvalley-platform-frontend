import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Link } from "react-router-dom";
import { ActionLink, CardMessage, Switch, TextField } from "@/components/ds";
import { cn } from "@/lib/utils";
import styles from "@/components/dataRoom/dataRoom.module.css";
import { LoadingState } from "@/components/LoadingState";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { LIST_CONNECTIONS_URL, type Connection } from "@/lib/connections";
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
};

function toIsoEndOfDay(dateStr: string): string | null {
  if (!dateStr) return null;
  return new Date(`${dateStr}T23:59:59`).toISOString();
}

function toDateInputValue(iso: string | null): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

/** Compartir un documento o carpeta con un fondo puntual, con vencimiento opcional — además del atajo "compartido con todos los conectados" (solo documentos, is_public). */
export function ShareDialog({ open, onOpenChange, companyId, resourceType, resourceId, resourceName, isPublic, onTogglePublic }: Props) {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [loadingConnections, setLoadingConnections] = useState(false);
  const [connectionsFailed, setConnectionsFailed] = useState(false);
  const { shares, loading, isError, errorStatus, sharingId, load, isShared, shareWith, unshareWith } = useResourceShares(companyId, resourceType);
  useUnauthorizedRedirect(errorStatus);
  const [draftExpiry, setDraftExpiry] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open || !companyId) return;
    load(resourceId);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, companyId, resourceId]);

  const shareFor = (connectionId: string) => shares.find((s) => s.connection_id === connectionId && !s.is_expired);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn(styles.modal, "shadow-none")}>
        <DialogHeader>
          <DialogTitle className={styles.modalTitle}>Compartir "{resourceName}"</DialogTitle>
          <DialogDescription>
            {resourceType === "folder"
              ? "Compartir una carpeta comparte automáticamente todo lo que tiene adentro, incluidas las subcarpetas."
              : "Elige con qué fondos conectados compartir este documento."}
          </DialogDescription>
        </DialogHeader>

        {resourceType === "document" && onTogglePublic && (
          <Switch
            className={styles.sharePublic}
            label="Todos los fondos conectados"
            hint="Incluye automáticamente a los que se conecten después."
            checked={!!isPublic}
            onCheckedChange={onTogglePublic}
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
            <CardMessage tone="error">No pudimos cargar tus conexiones. Cierra esta ventana y ábrela de nuevo en unos segundos.</CardMessage>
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
                          shareWith(resourceId, c, expiry);
                        } else {
                          unshareWith(resourceId, c);
                        }
                      }}
                    />
                    {active && (
                      <TextField
                        label="Vence"
                        hint="Si lo dejas vacío, no vence."
                        type="date"
                        value={draftExpiry[c.connection_id] ?? toDateInputValue(share?.expires_at ?? null)}
                        onChange={(e) => {
                          const next = e.target.value;
                          setDraftExpiry((prev) => ({ ...prev, [c.connection_id]: next }));
                          shareWith(resourceId, c, toIsoEndOfDay(next));
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
