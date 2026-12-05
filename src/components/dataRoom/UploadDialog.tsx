import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FormDialog } from "@/components/FormDialog";
import { SelectField, TextField } from "@/components/ds";
import { cn } from "@/lib/utils";
import styles from "@/components/dataRoom/dataRoom.module.css";
import { TaskSelector } from "@/components/dataRoom/TaskSelector";
import type { DataRoomTask } from "@/lib/dataRoom";
import { validateUploadFile } from "@/lib/uploadValidation";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folderLabel: string;
  tasks: DataRoomTask[];
  busy?: boolean;
  /** Un miembro sube documentos privados: decidir qué ve el fondo es de quien administra la startup (D57). */
  isOwner?: boolean;
  /** Aviso de espacio del plan (aparece desde el 80%). */
  notice?: ReactNode;
  onSubmit: (input: { name: string; file: File; taskId: string | null; isPublic: boolean }) => void;
};

/** "Agregar documento" — elegís una tarea del Roadmap (autocompleta el nombre) o cargás uno libre. */
export function UploadDialog({ open, onOpenChange, folderLabel, tasks, busy = false, isOwner = true, notice, onSubmit }: Props) {
  const [taskId, setTaskId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [isPublic, setIsPublic] = useState(isOwner);
  const [fileError, setFileError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setTaskId(null);
      setName("");
      setFile(null);
      setIsPublic(isOwner);
      setFileError(null);
    }
  }, [open, isOwner]);

  const isOther = taskId === null;
  const effectiveName = isOther ? name : (tasks.find((t) => t.id === taskId)?.title ?? "");

  const handleSubmit = () => {
    if (!effectiveName.trim()) {
      toast.error("Ponle un nombre al documento");
      return;
    }
    if (!file) {
      toast.error("Elige un archivo para subir");
      return;
    }
    const invalid = validateUploadFile(file);
    if (invalid) {
      setFileError(invalid);
      return;
    }
    onSubmit({ name: effectiveName.trim(), file, taskId, isPublic: isOwner ? isPublic : false });
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Agregar documento"
      description={`Carpeta: ${folderLabel}`}
      onSubmit={handleSubmit}
      submitLabel="Guardar documento"
      busy={busy}
      contentClassName={cn(styles.modal, "shadow-none")}
    >
      {notice}
      <TaskSelector
        label="Tarea del Roadmap (opcional)"
        hint="Elige qué documento estás cargando."
        tasks={tasks}
        value={taskId}
        onChange={(v) => {
          setTaskId(v);
          if (v) setName(tasks.find((t) => t.id === v)?.title ?? "");
        }}
        noneLabel="Otro documento (sin vincular)"
        showDoneSuffix
      />

      {isOther && (
        <TextField label="Nombre" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del documento" />
      )}

      <TextField
        label="Archivo"
        type="file"
        className={styles.fileField}
        error={fileError ? <span role="alert">{fileError}</span> : undefined}
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          setFile(f);
          setFileError(f ? validateUploadFile(f) : null);
        }}
      />

      {isOwner ? (
        <SelectField label="Privacidad" value={isPublic ? "public" : "private"} onChange={(e) => setIsPublic(e.target.value === "public")}>
          <option value="public">Visible para los fondos conectados</option>
          <option value="private">Privado · solo tu startup</option>
        </SelectField>
      ) : (
        <p className={styles.help}>El documento queda privado. Lo que ve el fondo lo define quien administra tu startup.</p>
      )}
    </FormDialog>
  );
}
