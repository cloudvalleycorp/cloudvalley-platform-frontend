import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FormDialog } from "@/components/FormDialog";
import { TextField } from "@/components/ds";
import { cn } from "@/lib/utils";
import styles from "@/components/dataRoom/dataRoom.module.css";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "rename";
  initialName?: string;
  busy?: boolean;
  onSubmit: (name: string) => void;
};

/** Crear o renombrar una carpeta — un solo campo, mismo diálogo para los dos modos. */
export function FolderNameDialog({ open, onOpenChange, mode, initialName = "", busy = false, onSubmit }: Props) {
  const [name, setName] = useState(initialName);

  useEffect(() => {
    if (open) setName(initialName);
  }, [open, initialName]);

  const handleSubmit = () => {
    const next = name.trim();
    if (!next) {
      toast.error("Ponle un nombre a la carpeta");
      return;
    }
    onSubmit(next);
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={mode === "create" ? "Nueva carpeta" : "Renombrar carpeta"}
      description={mode === "create" ? "Elige un nombre para organizar tus documentos." : "Cambia el nombre de esta carpeta."}
      onSubmit={handleSubmit}
      submitLabel={mode === "create" ? "Crear carpeta" : "Guardar nombre"}
      busy={busy}
      contentClassName={cn(styles.modal, "shadow-none")}
    >
      <TextField
        label="Nombre"
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
        placeholder="Ej: Contratos 2026"
      />
    </FormDialog>
  );
}
