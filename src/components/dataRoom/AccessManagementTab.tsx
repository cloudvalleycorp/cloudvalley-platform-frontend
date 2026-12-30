import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, FileText, Folder, BarChart3, Unlink } from "lucide-react";
import { Badge, Card, IconButton } from "@/components/ds";
import { cn } from "@/lib/utils";
import styles from "@/components/dataRoom/dataRoom.module.css";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { LoadError } from "@/components/LoadError";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { DocumentAnalyticsSheet } from "@/components/dataRoom/DocumentAnalyticsSheet";
import { FolderAnalyticsSheet } from "@/components/dataRoom/FolderAnalyticsSheet";
import { handleMembershipError } from "@/lib/membership";
import { UNSHARE_DOCUMENT_URL, UNSHARE_FOLDER_URL, type AnyResourceShare } from "@/lib/dataRoom";
import { useAllDocumentShares } from "@/hooks/useAllDocumentShares";

type Props = {
  companyId: string | null;
  documentIdsUnderFolder: (folderId: string) => string[];
  /** Lleva a Explorar, donde se comparte. */
  onExplore?: () => void;
};

/** "ok": se quitó el acceso. "handled": falló y handleMembershipError ya avisó con su toast. "failed": falló sin aviso propio. */
type UnshareResult = "ok" | "handled" | "failed";

/** Qué pierde el fondo al revocar, según el recurso. El aviso no promete más de lo que garantiza el servidor. */
export function revokeConsequence(share: AnyResourceShare): string {
  if (share.resource_type === "folder") {
    return "Con la carpeta pierde todo lo que contiene. Si algún documento le llega también por otra vía, lo seguirá viendo.";
  }
  return "Si también le llega por una carpeta o por «todos los fondos», lo seguirá viendo por esa vía.";
}

async function unshare(companyId: string, share: AnyResourceShare): Promise<UnshareResult> {
  const url = share.resource_type === "document" ? UNSHARE_DOCUMENT_URL : UNSHARE_FOLDER_URL;
  const idKey = share.resource_type === "document" ? "document_id" : "folder_id";
  const resourceId = share.resource_type === "document" ? share.document_id : share.folder_id;
  const res = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ company_id: companyId, [idKey]: resourceId, connection_id: share.connection_id }),
  });
  if (await handleMembershipError(res)) return "handled";
  return res.ok ? "ok" : "failed";
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" });
}

/** Gestión de Accesos — todo lo compartido, agrupado por fondo conectado. Revocar reusa unshare-document/unshare-folder; la actividad reusa las analytics sheets ya construidas para documentos/carpetas individuales. */
export function AccessManagementTab({ companyId, documentIdsUnderFolder, onExplore }: Props) {
  const { groups, loading, isError, errorStatus, retry, reload } = useAllDocumentShares(companyId);
  useUnauthorizedRedirect(errorStatus);
  const [openConnectionId, setOpenConnectionId] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<{ share: AnyResourceShare; counterpartName: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [viewingDoc, setViewingDoc] = useState<string | null>(null);
  const [viewingFolder, setViewingFolder] = useState<{ id: string; name: string } | null>(null);

  const confirmRevoke = async () => {
    if (!revoking || !companyId) return;
    setBusy(true);
    try {
      const result = await unshare(companyId, revoking.share);
      if (result === "ok") {
        toast.success(`Se quitó este acceso de ${revoking.counterpartName}`);
        setRevoking(null);
        reload();
      } else if (result === "failed") {
        toast.error("No se pudo revocar el acceso. No se aplicó ningún cambio: reintenta en unos minutos.");
      }
    } catch {
      toast.error("No pudimos conectar con el servidor. Revisa tu conexión y reintenta.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState variant="centered" className="py-12" />;

  if (isError) return errorStatus === 401 ? null : <LoadError what="los accesos" status={errorStatus} onRetry={retry} />;

  if (groups.length === 0) {
    return (
      <EmptyState
        icon={Unlink}
        title="Todavía no has compartido nada con ningún fondo en particular."
        description="Aquí vas a ver qué comparte cada fondo y podrás quitar el acceso cuando quieras. Así controlas quién ve tus documentos. Comparte un documento o una carpeta desde Explorar."
        action={onExplore ? { label: "Abrir Explorar", onClick: onExplore } : undefined}
      />
    );
  }

  return (
    <Card className={styles.listCard}>
      {groups.map((group) => {
        const isOpen = openConnectionId === group.connection_id;
        return (
          <div key={group.connection_id} className={styles.group}>
            <button
              type="button"
              onClick={() => setOpenConnectionId(isOpen ? null : group.connection_id)}
              aria-expanded={isOpen}
              className={styles.rowMain}
            >
              {isOpen ? (
                <ChevronDown className={styles.icon} aria-hidden="true" />
              ) : (
                <ChevronRight className={styles.icon} aria-hidden="true" />
              )}
              <span className={styles.groupName}>{group.counterpart_name}</span>
              <span className={styles.metaCount}>
                {group.shares.length} recurso{group.shares.length === 1 ? "" : "s"} compartido{group.shares.length === 1 ? "" : "s"}
              </span>
            </button>
            {isOpen && (
              <div className={styles.subList}>
                {group.shares.map((share) => {
                  const name = share.resource_type === "document" ? share.document_name : share.folder_name;
                  const key = `${share.resource_type}:${share.document_id ?? share.folder_id}`;
                  return (
                    <div key={key} className={cn(styles.row, styles.docRow, styles.subRow)}>
                      <div className={styles.docInfo}>
                        {share.resource_type === "document" ? (
                          <FileText className={styles.icon} aria-hidden="true" />
                        ) : (
                          <Folder className={styles.icon} aria-hidden="true" />
                        )}
                        <div className={styles.text}>
                          <div className={styles.name}>
                            {name}
                            {share.is_expired && <Badge>Vencido</Badge>}
                          </div>
                          <div className={styles.meta}>
                            Compartido el {formatDate(share.shared_at)}
                            {share.shared_by_name ? ` por ${share.shared_by_name}` : ""}
                            {share.expires_at ? ` · vence el ${formatDate(share.expires_at)}` : ""}
                          </div>
                        </div>
                      </div>
                      <div className={styles.docActions}>
                        <IconButton
                          variant="ghost"
                          size="sm"
                          label={`Ver actividad de ${name}`}
                          title="Ver actividad"
                          icon={<BarChart3 aria-hidden="true" />}
                          onClick={() => {
                            if (share.resource_type === "document" && share.document_id) setViewingDoc(share.document_id);
                            if (share.resource_type === "folder" && share.folder_id && share.folder_name) {
                              setViewingFolder({ id: share.folder_id, name: share.folder_name });
                            }
                          }}
                        />
                        <IconButton
                          variant="danger"
                          size="sm"
                          label={`Revocar acceso a ${name}`}
                          title="Revocar acceso"
                          icon={<Unlink aria-hidden="true" />}
                          onClick={() => setRevoking({ share, counterpartName: group.counterpart_name })}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      <ConfirmationDialog
        open={!!revoking}
        onOpenChange={(o) => !o && setRevoking(null)}
        title="Revocar acceso"
        description={
          revoking ? (
            <>
              <strong>{revoking.counterpartName}</strong> ya no podrá ver{" "}
              {revoking.share.resource_type === "document" ? revoking.share.document_name : revoking.share.folder_name}{" "}
              por este acceso. {revokeConsequence(revoking.share)}
            </>
          ) : (
            ""
          )
        }
        confirmLabel="Revocar acceso"
        variant="destructive"
        busy={busy}
        onConfirm={confirmRevoke}
      />

      <DocumentAnalyticsSheet
        open={!!viewingDoc}
        onOpenChange={(o) => !o && setViewingDoc(null)}
        companyId={companyId}
        documentId={viewingDoc}
      />

      {viewingFolder && (
        <FolderAnalyticsSheet
          open={!!viewingFolder}
          onOpenChange={(o) => !o && setViewingFolder(null)}
          companyId={companyId}
          folderName={viewingFolder.name}
          documentIds={documentIdsUnderFolder(viewingFolder.id)}
        />
      )}
    </Card>
  );
}
