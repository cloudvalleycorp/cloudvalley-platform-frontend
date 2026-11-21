import { useRef, useState, type ReactNode } from "react";
import { Textarea } from "@/components/ui/textarea";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { REASON_MAX, REASON_MIN, isValidReason } from "@/lib/plans";

/**
 * Diálogo de confirmación con motivo obligatorio (10 a 500 caracteres). El motivo viaja al servidor, que igual lo valida y lo audita.
 * `onSubmit` devuelve un mensaje de error (se muestra en el diálogo) o null si salió bien; el padre cierra el diálogo.
 */
export function ReasonDialog({
  title,
  description,
  submitLabel,
  submitVariant = "default",
  busyLabel = "Guardando…",
  onSubmit,
  onClose,
  idPrefix = "reason-dialog",
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  submitLabel: string;
  submitVariant?: "default" | "destructive";
  busyLabel?: string;
  onSubmit: (reason: string) => Promise<string | null>;
  onClose: () => void;
  idPrefix?: string;
  children?: ReactNode;
}) {
  const [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const inflight = useRef(false); // guarda síncrona contra el doble clic
  const invalid = !isValidReason(reason);

  const submit = async () => {
    if (inflight.current) return;
    setSubmitted(true);
    setServerError(null);
    if (invalid) return;
    inflight.current = true;
    setBusy(true);
    try {
      setServerError(await onSubmit(reason.trim()));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  };

  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title={title}
      description={description}
      onSubmit={() => void submit()}
      submitLabel={busy ? busyLabel : submitLabel}
      submitVariant={submitVariant}
      busy={busy}
    >
      {children}
      <FormField
        label="Motivo"
        htmlFor={`${idPrefix}-reason`}
        helpText={`Entre ${REASON_MIN} y ${REASON_MAX} caracteres. Queda registrado. ${reason.trim().length} de ${REASON_MAX}.`}
        error={submitted && invalid ? `El motivo es obligatorio: entre ${REASON_MIN} y ${REASON_MAX} caracteres.` : undefined}
      >
        <Textarea id={`${idPrefix}-reason`} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={submitted && invalid ? true : undefined} />
      </FormField>
      {serverError && (
        <p role="alert" className="text-sm text-destructive-dark">
          {serverError}
        </p>
      )}
    </FormDialog>
  );
}
