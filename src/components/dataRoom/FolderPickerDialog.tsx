import { useState } from "react";
import { ChevronRight, ChevronDown, Folder, FolderPlus, FolderClosed } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button, IconButton } from "@/components/ds";
import styles from "@/components/dataRoom/dataRoom.module.css";
import { EmptyState } from "@/components/EmptyState";
import { cn } from "@/lib/utils";
import { FolderNameDialog } from "@/components/dataRoom/FolderNameDialog";
import type { FolderNode } from "@/hooks/useDocumentFolders";

function PickerRow({
  node,
  depth,
  selectedId,
  excludeIds,
  onSelect,
  onCreateChild,
}: {
  node: FolderNode;
  depth: number;
  selectedId: string | null;
  excludeIds?: Set<string>;
  onSelect: (id: string) => void;
  onCreateChild: (parentId: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const disabled = excludeIds?.has(node.id) ?? false;
  return (
    <div>
      <div className={styles.treeRow} style={{ paddingLeft: `calc(var(--space-4) * ${depth})` }}>
        {node.children.length > 0 ? (
          <IconButton
            variant="ghost"
            size="sm"
            onClick={() => setOpen((o) => !o)}
            label={open ? `Colapsar ${node.name}` : `Expandir ${node.name}`}
            aria-expanded={open}
            icon={open ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
          />
        ) : (
          <span className={styles.treeSpacer} />
        )}
        <button
          type="button"
          disabled={disabled}
          aria-pressed={selectedId === node.id && !disabled}
          className={cn(styles.rowMain, styles.treeSelect)}
          onClick={() => onSelect(node.id)}
        >
          <Folder className={styles.icon} aria-hidden="true" />
          <span className={styles.groupName}>{node.name}</span>
        </button>
        {!disabled && (
          <IconButton
            variant="ghost"
            size="sm"
            onClick={() => onCreateChild(node.id)}
            label={`Crear subcarpeta dentro de ${node.name}`}
            title="Crear subcarpeta aquí"
            icon={<FolderPlus aria-hidden="true" />}
          />
        )}
      </div>
      {open &&
        node.children.map((child) => (
          <PickerRow
            key={child.id}
            node={child}
            depth={depth + 1}
            selectedId={selectedId}
            excludeIds={excludeIds}
            onSelect={onSelect}
            onCreateChild={onCreateChild}
          />
        ))}
    </div>
  );
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  tree: FolderNode[];
  /** Ids que no se pueden elegir (la carpeta que se está moviendo + sus descendientes). */
  excludeIds?: Set<string>;
  /** true en "mover carpeta" (la raíz es un destino válido); false al elegir dónde subir un documento nuevo. */
  allowRoot?: boolean;
  confirmLabel?: string;
  onCreateFolder: (name: string, parentFolderId: string | null) => Promise<string | null>;
  onConfirm: (folderId: string | null) => void;
};

/** Árbol de carpetas para elegir un destino — subir un documento nuevo o mover una carpeta. Permite crear una carpeta sin salir del diálogo. */
export function FolderPickerDialog({
  open,
  onOpenChange,
  title,
  description,
  tree,
  excludeIds,
  allowRoot = false,
  confirmLabel = "Elegir",
  onCreateFolder,
  onConfirm,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creatingUnder, setCreatingUnder] = useState<string | null | undefined>(undefined);
  const [creating, setCreating] = useState(false);

  const handleCreate = async (name: string) => {
    setCreating(true);
    const folderId = await onCreateFolder(name, creatingUnder ?? null);
    setCreating(false);
    if (folderId) {
      setSelectedId(folderId);
      setCreatingUnder(undefined);
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (!o) setSelectedId(null);
          onOpenChange(o);
        }}
      >
        <DialogContent className={cn(styles.modal, "shadow-none")}>
          <DialogHeader>
            <DialogTitle className={styles.modalTitle}>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>

          <div className={styles.tree}>
            {allowRoot && (
              <div className={styles.treeRow}>
                <span className={styles.treeSpacer} />
                <button
                  type="button"
                  aria-pressed={selectedId === null}
                  className={cn(styles.rowMain, styles.treeSelect)}
                  onClick={() => setSelectedId(null)}
                >
                  <FolderClosed className={styles.icon} aria-hidden="true" />
                  <span className={styles.groupName}>Raíz de Data Room</span>
                </button>
              </div>
            )}
            {tree.length === 0 ? (
              <EmptyState
                bordered={false}
                icon={Folder}
                title="Todavía no has creado ninguna carpeta."
                description="Aquí vas a ver tus carpetas para elegir un destino. Crea la primera con Nueva carpeta en la raíz."
              />
            ) : (
              tree.map((node) => (
                <PickerRow
                  key={node.id}
                  node={node}
                  depth={0}
                  selectedId={selectedId}
                  excludeIds={excludeIds}
                  onSelect={setSelectedId}
                  onCreateChild={(parentId) => setCreatingUnder(parentId)}
                />
              ))
            )}
          </div>

          <Button size="sm" className={styles.treeNewRoot} icon={<FolderPlus aria-hidden="true" />} onClick={() => setCreatingUnder(null)}>
            Nueva carpeta en la raíz
          </Button>

          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button variant="primary" disabled={selectedId === null && !allowRoot} onClick={() => onConfirm(selectedId)}>
              {confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <FolderNameDialog
        open={creatingUnder !== undefined}
        onOpenChange={(o) => !o && setCreatingUnder(undefined)}
        mode="create"
        busy={creating}
        onSubmit={handleCreate}
      />
    </>
  );
}
