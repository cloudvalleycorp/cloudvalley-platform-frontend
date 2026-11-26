import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
      toast.error("Ponele un nombre al documento");
      return;
    }
    if (!file) {
      toast.error("Elegí un archivo para subir");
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
      submitLabel="Guardar"
      busy={busy}
    >
      {notice}
      <FormField label="Tarea del Roadmap (opcional)">
        <TaskSelector
          tasks={tasks}
          value={taskId}
          onChange={(v) => {
            setTaskId(v);
            if (v) setName(tasks.find((t) => t.id === v)?.title ?? "");
          }}
          placeholder="Elegí qué documento estás cargando"
          noneLabel="Otro documento (sin vincular)"
          showDoneSuffix
          className="w-full"
        />
      </FormField>

      {isOther && (
        <FormField label="Nombre">
          <Input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre del documento"
          />
        </FormField>
      )}

      <FormField label="Archivo">
        <Input
          type="file"
          aria-invalid={fileError ? true : undefined}
          aria-describedby={fileError ? "upload-file-error" : undefined}
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setFile(f);
            setFileError(f ? validateUploadFile(f) : null);
          }}
        />
        {fileError && (
          <p id="upload-file-error" role="alert" className="text-sm text-destructive-dark mt-1.5">
            {fileError}
          </p>
        )}
      </FormField>

      {isOwner ? (
      <FormField label="Privacidad">
        <Select value={isPublic ? "public" : "private"} onValueChange={(v) => setIsPublic(v === "public")}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="public">Visible para inversores conectados</SelectItem>
            <SelectItem value="private">Privado · solo vos</SelectItem>
          </SelectContent>
        </Select>
      </FormField>
      ) : (
        <p className="text-sm text-muted-foreground">El documento queda privado. Lo que ve el fondo lo define quien administra tu startup.</p>
      )}
    </FormDialog>
  );
}
