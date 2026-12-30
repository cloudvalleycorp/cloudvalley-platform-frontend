import { useEffect, useRef, useState, type ReactNode } from "react";
import { FormDialog } from "@/components/FormDialog";
import { SelectField, TextField } from "@/components/ds";
import styles from "@/components/dataRoom/dataRoom.module.css";
import { TaskSelector } from "@/components/dataRoom/TaskSelector";
import type { DataRoomTask, FolderSharingState } from "@/lib/dataRoom";
import { ALLOWED_UPLOAD_EXTENSIONS, validateUploadFile } from "@/lib/uploadValidation";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folderLabel: string;
  tasks: DataRoomTask[];
  busy?: boolean;
  /** Un miembro sube documentos privados: decidir qué ve el fondo es de quien administra la startup (D57). */
  isOwner?: boolean;
  /** La carpeta destino (o una ancestra) llega a algún fondo: "unknown" si no se pudo saber (ver folderSharingState). */
  folderSharing?: FolderSharingState;
  /** Fondos con los que está compartida la carpeta, si ya están cargados (el dueño); vacío si no se conocen. */
  folderShareNames?: string[];
  /** Aviso de espacio del plan (aparece desde el 80%). */
  notice?: ReactNode;
  onSubmit: (input: { name: string; file: File; taskId: string | null; isPublic: boolean }) => void;
  /** Desde la guía del Data Room: el nombre ya está decidido, no se elige tarea ni se escribe. */
  fixedName?: string | null;
  /** Privacidad inicial para quien administra la startup. Desde la guía es false: son documentos sensibles (cap table, estados financieros) y nacen privados. */
  defaultPublic?: boolean;
};

// Una sola línea de visibilidad debajo de Privacidad, siempre presente (no corre el botón Guardar). Depende de la opción elegida y
// nunca afirma privacidad que no se sabe: con estado "unknown" lo dice.
function joinNames(names: string[]) {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}` : names[0];
}

function visibilityLine(isOwner: boolean, isPublic: boolean, sharing: FolderSharingState, names: string[]): string {
  if (isOwner) {
    if (isPublic) return "Lo verán todos tus fondos conectados apenas lo subas, también los que conectes después.";
    if (sharing === "shared") {
      if (names.length === 0) return "Esta carpeta está compartida con al menos un fondo: lo verá apenas lo subas.";
      return `Esta carpeta está compartida con ${joinNames(names)}: ${names.length > 1 ? "lo verán" : "lo verá"} apenas lo subas.`;
    }
    if (sharing === "unknown") return "No pudimos comprobar si esta carpeta está compartida. Si lo está, los fondos con acceso lo verán apenas lo subas.";
    return "Ningún fondo lo verá hasta que lo compartas.";
  }
  if (sharing === "shared") return "Esta carpeta está compartida con al menos un fondo: lo verá apenas lo subas.";
  if (sharing === "private") return "Ahora esta carpeta no está compartida. El fondo lo verá si quien administra tu startup comparte el documento o la carpeta.";
  return "El fondo lo verá solo si quien administra tu startup comparte este documento o esta carpeta.";
}

// El servidor rechaza nombres de más de 150 caracteres (clean_display_name): se avisa antes de enviar.
export const MAX_DOCUMENT_NAME_LENGTH = 150;
const MISSING_NAME_MESSAGE = "Ponle un nombre al documento.";
const MISSING_FILE_MESSAGE = "Elige un archivo para subir.";

/** Nombre propuesto a partir del archivo: sin extensión, con guiones bajos como espacios y dentro del largo permitido. */
function nameFromFile(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  return stem.replace(/_/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, MAX_DOCUMENT_NAME_LENGTH);
}

const PRIVATE_OPTION: Record<FolderSharingState, string> = {
  shared: "Solo los fondos con acceso a la carpeta",
  private: "Privado, solo tu startup",
  unknown: "Privado, salvo que la carpeta esté compartida",
};

/** "Agregar documento" — eliges una tarea del Roadmap (autocompleta el nombre) o cargas uno libre. */
export function UploadDialog({ open, onOpenChange, folderLabel, tasks, busy = false, isOwner = true, folderSharing = "unknown", folderShareNames = [], notice, onSubmit, fixedName = null, defaultPublic = true }: Props) {
  const [taskId, setTaskId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [isPublic, setIsPublic] = useState(isOwner && defaultPublic);
  const [fileError, setFileError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameEdited, setNameEdited] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setNameError(null);
      setNameEdited(false);
      setTaskId(null);
      setName("");
      setFile(null);
      setIsPublic(isOwner && defaultPublic);
      setFileError(null);
    }
  }, [open, isOwner, defaultPublic]);

  const line = visibilityLine(isOwner, isPublic, folderSharing, folderShareNames);
  const isOther = taskId === null;
  const effectiveName = fixedName ?? (isOther ? name : (tasks.find((t) => t.id === taskId)?.title ?? ""));

  const handleSubmit = () => {
    const nameProblem = !effectiveName.trim()
      ? MISSING_NAME_MESSAGE
      : effectiveName.trim().length > MAX_DOCUMENT_NAME_LENGTH
        ? `El nombre puede tener hasta ${MAX_DOCUMENT_NAME_LENGTH} caracteres.`
        : null;
    const fileProblem = !file ? MISSING_FILE_MESSAGE : validateUploadFile(file);
    setNameError(nameProblem);
    setFileError(fileProblem);
    // Foco en el primer campo con error (el archivo va primero en el formulario).
    if (fileProblem) return fileRef.current?.focus();
    if (nameProblem) return nameRef.current?.focus();
    if (!file) return;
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
      submitLabel={fixedName ? "Subir documento" : "Guardar documento"}
      busy={busy}
    >
      {notice}
      <TextField
        ref={fileRef}
        label="Archivo"
        type="file"
        accept={ALLOWED_UPLOAD_EXTENSIONS.map((ext) => `.${ext}`).join(",")}
        className={styles.fileField}
        error={fileError ? <span role="alert">{fileError}</span> : undefined}
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          setFile(f);
          const problem = f ? validateUploadFile(f) : null;
          setFileError(problem);
          // El nombre se propone solo desde un archivo válido: uno rechazado no deja su nombre en el campo.
          if (f && !problem && isOther && !nameEdited) {
            setName(nameFromFile(f.name));
            setNameError(null);
          }
        }}
      />

      {!fixedName && (
      <TaskSelector
        label="Tarea que cumple (opcional)"
        hint="Si eliges una tarea, queda cumplida al guardar el documento."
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

      {isOther && !fixedName && (
        <TextField
          ref={nameRef}
          label="Nombre"
          hint="Si no lo cambias, usamos el nombre del archivo."
          value={name}
          maxLength={MAX_DOCUMENT_NAME_LENGTH}
          onChange={(e) => {
            setName(e.target.value);
            setNameEdited(true);
            setNameError(null);
          }}
          placeholder="Nombre del documento"
          error={nameError ? <span role="alert">{nameError}</span> : undefined}
        />
      )}

      {isOwner ? (
        <SelectField label="Privacidad" value={isPublic ? "public" : "private"} onChange={(e) => setIsPublic(e.target.value === "public")}>
          <option value="public">Visible para tus fondos conectados</option>
          <option value="private">{PRIVATE_OPTION[folderSharing]}</option>
        </SelectField>
      ) : null}
      <p className={`${styles.help} ${styles.visibilityLine}`}>{line}</p>
    </FormDialog>
  );
}
