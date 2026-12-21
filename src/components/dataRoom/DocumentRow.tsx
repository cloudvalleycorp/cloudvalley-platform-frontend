import { safeHttpUrl } from "@/lib/safeUrl";
import { useUrlPanel } from "@/hooks/useUrlState";
import { AlertTriangle, BarChart3, Download, ExternalLink, FileText, MoreVertical, RefreshCw, ShieldCheck, Share2, Trash2, Upload } from "lucide-react";
import { useRef } from "react";
import { cn } from "@/lib/utils";
import { Badge, IconButton } from "@/components/ds";
import styles from "@/components/dataRoom/dataRoom.module.css";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DocumentStatusBadge } from "@/components/dataRoom/DocumentStatusBadge";
import { TaskSelector } from "@/components/dataRoom/TaskSelector";
import { ShareDialog } from "@/components/dataRoom/ShareDialog";
import { DocumentAnalyticsSheet } from "@/components/dataRoom/DocumentAnalyticsSheet";
import { useDocumentViewTracking } from "@/hooks/useDocumentViewTracking";
import { fileStateMessage } from "@/lib/uploadValidation";
import { documentSharingLabel, type DataRoomDocument, type DataRoomTask } from "@/lib/dataRoom";

type Props = {
  doc: DataRoomDocument;
  tasks: DataRoomTask[];
  /** Subir/reemplazar/eliminar/vincular tarea — true para cualquier miembro del equipo, false para un inversor. */
  canEdit: boolean;
  /** Privacidad y revisión — true solo para el owner de la startup. */
  isOwner: boolean;
  /** Necesario para ShareDialog (fetch de conexiones/shares) — null del lado investor, donde isOwner ya es false y el botón de compartir no se muestra. */
  companyId?: string | null;
  /** Badge "Roadmap: <tarea>" — se oculta en la vista de inversor (metadata interna, no aporta ahí). */
  showRoadmapBadge?: boolean;
  /** Resaltado temporal — llegada por deep-link desde ?doc= (Dashboard > Data Readiness). */
  highlighted?: boolean;
  /** Solo documentos legacy (folder_id null, ver "Sin categorizar") — su categoría vieja, a modo de contexto. */
  legacyCategoryLabel?: string;
  onOpen: () => void;
  onUpload: (file: File) => void;
  onDelete: () => void;
  onLinkTask: (taskId: string | null) => void;
  onTogglePrivacy: (next: boolean) => void;
  onSetVerified: (next: boolean) => void;
};

export function DocumentRow({
  doc,
  tasks,
  canEdit,
  isOwner,
  companyId = null,
  showRoadmapBadge = true,
  highlighted = false,
  legacyCategoryLabel,
  onOpen,
  onUpload,
  onDelete,
  onLinkTask,
  onTogglePrivacy,
  onSetVerified,
}: Props) {
  // Compartir y Actividad son tareas con URL: ?panel=compartir-documento-<id> / ?panel=actividad-documento-<id>.
  const [sharing, setSharing] = useUrlPanel(`compartir-documento-${doc.id}`);
  const [viewingActivity, setViewingActivity] = useUrlPanel(`actividad-documento-${doc.id}`);
  const { trackOpen, trackDownload } = useDocumentViewTracking();
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadLabel = doc.status === "missing" ? "Subir documento" : "Reemplazar documento";

  // El servidor niega la URL de lectura si el archivo no coincide con lo registrado o no pudo verificarlo: se dice por qué en vez de dejar la fila muda.
  const fileStateNote = doc.file_url ? null : fileStateMessage(doc.file_state, isOwner);

  const handleOpen = () => {
    trackOpen(doc.id);
    onOpen();
  };

  const handleDownload = () => {
    const fileUrl = safeHttpUrl(doc.file_url);
    if (!fileUrl) return;
    trackDownload(doc.id);
    const a = document.createElement("a");
    a.href = fileUrl;
    a.download = doc.name;
    a.rel = "noopener noreferrer";
    a.target = "_blank";
    a.click();
  };

  // Con el archivo faltante y sin URL, el único gesto del menú sería Eliminar: va como ícono, sin menú de una opción.
  const onlyDelete = doc.status === "missing" && !doc.file_url;

  // El estado de compartido va en la línea de detalle del nombre para que ícono y nombre empiecen en el mismo lugar en todas las filas.
  // Una sola regla para dueño y miembro: Visible, Compartido (n), Compartido por carpeta y Privado (solo si el servidor lo afirma).
  // Sin rótulo solo cuando no se sabe o el documento está por subir: así "sin chip" nunca se lee como privado.
  const sharingLabel = documentSharingLabel(doc);
  const sharingBadge = sharingLabel ? <Badge title={isOwner ? undefined : "Solo un owner puede cambiar esto"}>{sharingLabel}</Badge> : null;

  // D204: "Revisado" significa que la startup revisó su archivo. Sin fecha válida no hay línea (el badge ya lo dice).
  const reviewedAt = doc.status === "verified" && doc.verified_at ? new Date(doc.verified_at) : null;
  const reviewedLine =
    reviewedAt && !Number.isNaN(reviewedAt.getTime())
      ? `${canEdit ? "Revisado el" : "Revisado por la startup el"} ${reviewedAt.toLocaleDateString("es-AR", {
          day: "numeric",
          month: "short",
          ...(reviewedAt.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}),
        })}`
      : null;

  return (
    <div id={`doc-${doc.id}`} className={cn(styles.row, styles.docRow, highlighted && styles.docHighlighted)}>
      <div className={styles.docInfo}>
        <span className={styles.docStatus}>
          <DocumentStatusBadge status={doc.status} />
        </span>
        <div className={styles.text}>
          <div className={styles.name}>{doc.name}</div>
          {doc.status !== "missing" && (
            <div className={styles.meta}>
              {doc.uploaded_by_name ? `Subido por ${doc.uploaded_by_name} el ` : "Subido el "}
              {new Date(doc.created_at).toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" })}
            </div>
          )}
          {reviewedLine && <div className={styles.meta}>{reviewedLine}</div>}
          {fileStateNote && (
            <div role="status" className={cn(styles.meta, styles.metaWarning)}>
              <AlertTriangle className={styles.metaIcon} aria-hidden="true" />
              {fileStateNote}
            </div>
          )}
          {showRoadmapBadge && doc.task_title && (
            <div className={styles.meta}>
              <FileText className={styles.metaIcon} aria-hidden="true" />
              Tarea: {doc.task_title}
            </div>
          )}
          {legacyCategoryLabel && <div className={styles.meta}>Categoría anterior: {legacyCategoryLabel}</div>}
          {/* Lado investor (canEdit=false): si lo ve pero no es is_public, es
              porque tu fondo tiene un share puntual — mostrarlo, con
              vencimiento si tiene. */}
          {canEdit && sharingBadge && <div className={styles.meta}>{sharingBadge}</div>}
          {!canEdit && !doc.is_public && (
            <div className={styles.meta}>
              Compartido con el fondo
              {doc.expires_at && ` · vence el ${new Date(doc.expires_at).toLocaleDateString("es-AR", { day: "numeric", month: "short" })}`}
            </div>
          )}
        </div>
      </div>
      <div className={styles.docActions}>
        {canEdit && (
          <TaskSelector
            label={`Tarea vinculada a ${doc.name}`}
            tasks={tasks}
            value={doc.task_id}
            onChange={onLinkTask}
            className={styles.taskSelect}
          />
        )}
        {doc.file_url && (
          <IconButton variant="ghost" size="sm" label={`Abrir ${doc.name}`} icon={<ExternalLink aria-hidden="true" />} onClick={handleOpen} />
        )}
        {/* Fondo (solo lectura): Abrir y Descargar como íconos, sin menú. */}
        {!canEdit && doc.file_url && (
          <IconButton variant="ghost" size="sm" label={`Descargar ${doc.name}`} icon={<Download aria-hidden="true" />} onClick={handleDownload} />
        )}
        {canEdit && (
          <>
            {doc.status === "missing" && (
              <IconButton
                variant="ghost"
                size="sm"
                label={`${uploadLabel}: ${doc.name}`}
                icon={<Upload aria-hidden="true" />}
                onClick={() => fileInput.current?.click()}
              />
            )}
            <input
              ref={fileInput}
              type="file"
              hidden
              aria-label={uploadLabel}
              onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])}
            />
            {isOwner ? (
              <>
                <IconButton
                  variant="ghost"
                  size="sm"
                  label={doc.is_public ? `Compartir ${doc.name} (visible para todos los fondos conectados)` : `Compartir ${doc.name}`}
                  icon={<Share2 aria-hidden="true" />}
                  onClick={() => setSharing(true)}
                />
                {companyId && (
                  <ShareDialog
                    open={sharing}
                    onOpenChange={setSharing}
                    companyId={companyId}
                    resourceType="document"
                    resourceId={doc.id}
                    resourceName={doc.name}
                    isPublic={doc.is_public}
                    onTogglePublic={onTogglePrivacy}
                    sharedViaFolder={doc.shared_via_folder === true}
                  />
                )}
              </>
            ) : null}
            {onlyDelete ? (
              <IconButton variant="ghost" size="sm" className={styles.deleteQuiet} label={`Eliminar ${doc.name}`} icon={<Trash2 aria-hidden="true" />} onClick={onDelete} />
            ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton variant="ghost" size="sm" label={`Más acciones para ${doc.name}`} icon={<MoreVertical aria-hidden="true" />} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className={cn(styles.menu, "shadow-none")}>
                {doc.file_url && (
                  <DropdownMenuItem onClick={handleDownload} className={styles.menuItem}>
                    <Download aria-hidden="true" />
                    Descargar
                  </DropdownMenuItem>
                )}
                {doc.status !== "missing" && (
                  <DropdownMenuItem onClick={() => fileInput.current?.click()} className={styles.menuItem}>
                    <RefreshCw aria-hidden="true" />
                    Reemplazar
                  </DropdownMenuItem>
                )}
                {isOwner && doc.status !== "missing" && (
                  <DropdownMenuItem onClick={() => onSetVerified(doc.status !== "verified")} className={styles.menuItem}>
                    <ShieldCheck aria-hidden="true" />
                    {doc.status === "verified" ? "Quitar revisado" : "Marcar como revisado"}
                  </DropdownMenuItem>
                )}
                {doc.file_url && isOwner && companyId && (
                  <DropdownMenuItem onClick={() => setViewingActivity(true)} className={styles.menuItem}>
                    <BarChart3 aria-hidden="true" />
                    Ver actividad
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={onDelete} className={cn(styles.menuItem, styles.menuDanger)}>
                  <Trash2 aria-hidden="true" />
                  Eliminar
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            )}
          </>
        )}
      </div>
      {isOwner && companyId && (
        <DocumentAnalyticsSheet open={viewingActivity} onOpenChange={setViewingActivity} companyId={companyId} documentId={doc.id} />
      )}
    </div>
  );
}
