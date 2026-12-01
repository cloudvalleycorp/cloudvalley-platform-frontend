import { useUrlPanel } from "@/hooks/useUrlState";
import { BarChart3, Folder, MoreVertical, Pencil, FolderInput, Share2, Trash2, Lock } from "lucide-react";
import { IconButton } from "@/components/ds";
import { cn } from "@/lib/utils";
import styles from "@/components/dataRoom/dataRoom.module.css";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ShareDialog } from "@/components/dataRoom/ShareDialog";
import { FolderAnalyticsSheet } from "@/components/dataRoom/FolderAnalyticsSheet";
import type { DataRoomFolder } from "@/lib/dataRoom";

type Props = {
  folder: DataRoomFolder;
  docCount: number;
  subfolderCount: number;
  /** Todos los document_id de esta carpeta y sus subcarpetas — para "Ver actividad" (useFolderAnalytics). */
  documentIds: string[];
  /** Tiene al menos un share activo (list-all-document-shares) — a diferencia de un documento, una carpeta no tiene is_public ni shared_connection_count, así que esto es lo único que indica "esta carpeta ya se comparte con alguien". */
  isShared?: boolean;
  canEdit: boolean;
  /** Compartir — igual que documentos, solo el owner de la startup. */
  isOwner: boolean;
  companyId: string | null;
  onOpen: () => void;
  onRename: () => void;
  onMove: () => void;
  onDelete: () => void;
};

/** Una subcarpeta dentro del directorio actual de Data Room — nombre, cantidad de contenido, acciones. */
export function FolderRow({ folder, docCount, subfolderCount, documentIds, isShared = false, canEdit, isOwner, companyId, onOpen, onRename, onMove, onDelete }: Props) {
  // Compartir y Actividad son tareas con URL: ?panel=compartir-carpeta-<id> / ?panel=actividad-carpeta-<id>.
  const [sharing, setSharing] = useUrlPanel(`compartir-carpeta-${folder.id}`);
  const [viewingActivity, setViewingActivity] = useUrlPanel(`actividad-carpeta-${folder.id}`);
  const countLabel = [
    subfolderCount > 0 ? `${subfolderCount} carpeta${subfolderCount === 1 ? "" : "s"}` : null,
    `${docCount} documento${docCount === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={cn(styles.row, canEdit && styles.rowWithMenu)}>
      <button type="button" onClick={onOpen} className={styles.rowMain}>
        <Folder className={styles.icon} aria-hidden="true" />
        <span className={styles.text}>
          <span className={styles.name}>
            {folder.name}
            {folder.is_locked && (
              <span role="img" title="Carpeta fija" aria-label="Carpeta fija" className={styles.mark}>
                <Lock className={styles.metaIcon} aria-hidden="true" />
              </span>
            )}
            {isOwner && isShared && (
              <span role="img" title="Compartida con al menos un fondo" aria-label="Compartida con al menos un fondo" className={styles.mark}>
                <Share2 className={styles.metaIcon} aria-hidden="true" />
              </span>
            )}
          </span>
          <span className={styles.meta}>{countLabel}</span>
        </span>
      </button>
      {canEdit && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton variant="ghost" size="sm" label={`Más acciones para ${folder.name}`} icon={<MoreVertical aria-hidden="true" />} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className={cn(styles.menu, "shadow-none")}>
            {isOwner && (
              <DropdownMenuItem onClick={() => setSharing(true)} className={styles.menuItem}>
                <Share2 aria-hidden="true" />
                Compartir
              </DropdownMenuItem>
            )}
            {isOwner && (
              <DropdownMenuItem onClick={() => setViewingActivity(true)} className={styles.menuItem}>
                <BarChart3 aria-hidden="true" />
                Ver actividad
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={onRename} className={styles.menuItem}>
              <Pencil aria-hidden="true" />
              Renombrar
            </DropdownMenuItem>
            {!folder.is_locked && (
              <DropdownMenuItem onClick={onMove} className={styles.menuItem}>
                <FolderInput aria-hidden="true" />
                Mover
              </DropdownMenuItem>
            )}
            {!folder.is_locked && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={onDelete} className={cn(styles.menuItem, styles.menuDanger)}>
                  <Trash2 aria-hidden="true" />
                  Eliminar
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {/* La fila no tiene onClick: lo que pasa dentro de estos diálogos no navega a la carpeta. */}
      {isOwner && companyId && (
        <>
          <ShareDialog
            open={sharing}
            onOpenChange={setSharing}
            companyId={companyId}
            resourceType="folder"
            resourceId={folder.id}
            resourceName={folder.name}
          />
          <FolderAnalyticsSheet
            open={viewingActivity}
            onOpenChange={setViewingActivity}
            companyId={companyId}
            folderName={folder.name}
            documentIds={documentIds}
          />
        </>
      )}
    </div>
  );
}
