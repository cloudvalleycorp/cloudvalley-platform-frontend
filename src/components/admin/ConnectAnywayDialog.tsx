import { useState } from "react";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { Textarea } from "@/components/ui/textarea";
import { REASON_MAX, REASON_MIN, isValidReason } from "@/lib/plans";

/**
 * "Conectar igual": el admin conecta aunque el fondo no tenga cupo. Exige motivo (10 a 500 caracteres) y avisa que queda
 * registrado. El servidor recibe `override_cap: true` y `reason`; sin eso responde 409 `connection_limit_reached`.
 */
export function ConnectAnywayDialog({
  companyName,
  fundName,
  cause,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  companyName: string;
  fundName: string;
  /** Por qué no hay cupo, en lenguaje del admin. */
  cause: string;
  busy: boolean;
  error: string | null;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const invalid = submitted && !isValidReason(reason);
  return (
    <FormDialog
      size="narrow"
      open
      onOpenChange={(o) => !o && !busy && onClose()}
      title="Conectar igual"
      description={`${cause} Si conectas igual, ${companyName} queda conectada a ${fundName} por encima del tope. Queda registrado con tu motivo.`}
      onSubmit={() => {
        setSubmitted(true);
        if (isValidReason(reason)) onConfirm(reason.trim());
      }}
      submitLabel={busy ? "Conectando…" : "Conectar igual"}
      busy={busy}
    >
      <FormField
        label="Motivo"
        htmlFor="override-reason"
        helpText={`Entre ${REASON_MIN} y ${REASON_MAX} caracteres. ${reason.trim().length} de ${REASON_MAX}.`}
        error={invalid ? `El motivo es obligatorio: entre ${REASON_MIN} y ${REASON_MAX} caracteres.` : undefined}
      >
        <Textarea id="override-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={invalid ? true : undefined} />
      </FormField>
      {error && (
        <p role="alert" className="text-base text-danger">
          {error}
        </p>
      )}
    </FormDialog>
  );
}
