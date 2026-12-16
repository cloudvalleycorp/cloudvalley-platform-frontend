import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FormDialog } from "@/components/FormDialog";
import { SelectField, TextField } from "@/components/ds";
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
  /** Desde la guía del Data Room: el nombre ya está decidido, no se elige tarea ni se escribe. */
  fixedName?: string | null;
};

// Quién ve el documento según la privacidad elegida. El servidor muestra al fondo conectado lo público y lo compartido
// (el documento o su carpeta): el texto no puede prometer menos que eso.
function visibilityHint(isOwner: boolean, isPublic: boolean) {
  if (!isOwner) return "El fondo lo ve solo si quien administra tu startup comparte con él el documento o su carpeta.";
  if (isPublic) return "Con la privacidad elegida, tus fondos conectados pueden ver el documento.";
  return "Con la privacidad elegida, el fondo lo ve solo si compartes con él el documento o su carpeta.";
}

/** "Agregar documento" — elegís una tarea del Roadmap (autocompleta el nombre) o cargás uno libre. */
export function UploadDialog({ open, onOpenChange, folderLabel, tasks, busy = false, isOwner = true, notice, onSubmit, fixedName = null }: Props) {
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
  const effectiveName = fixedName ?? (isOther ? name : (tasks.find((t) => t.id === taskId)?.title ?? ""));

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
      size="narrow"
      open={open}
      onOpenChange={onOpenChange}
      title={fixedName ? `Subir ${fixedName}` : "Agregar documento"}
      description={`Carpeta: ${folderLabel}`}
      onSubmit={handleSubmit}
      submitLabel="Guardar documento"
      busy={busy}
    >
      {notice}
      {!fixedName && (
      <TaskSelector
        label="Tarea del Roadmap (opcional)"
        hint={`Si eliges una tarea, queda cumplida al guardar el documento. ${visibilityHint(isOwner, isPublic)}`}
        tasks={tasks}
        value={taskId}
        onChange={(v) => {
          setTaskId(v);
          if (v) setName(tasks.find((t) => t.id === v)?.title ?? "");
        }}
        noneLabel="Otro documento (sin vincular)"
        showDoneSuffix
      />
      )}
      {fixedName && <p className={styles.help}>{visibilityHint(isOwner, isPublic)}</p>}

      {isOther && !fixedName && (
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
          <option value="public">Visible para inversores conectados</option>
          <option value="private">Privado · solo tú</option>
        </SelectField>
      ) : (
        <p className={styles.help}>El documento queda privado. Lo que ve el fondo lo define quien administra tu startup.</p>
      )}
    </FormDialog>
  );
}
