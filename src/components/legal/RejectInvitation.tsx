import { useRef, useState } from "react";
import { Button, Checkbox } from "@/components/ds";
import { FormDialog } from "@/components/FormDialog";
import { useAuth } from "@/contexts/AuthContext";
import { redirectToLogin } from "@/lib/navigation";
import { rejectInvitation } from "@/lib/legal";

export const REJECT_NOT_ALLOWED = "Con esta cuenta no se puede rechazar desde aquí. Puedes cerrar sesión o escribir a team@cloudvalley.vc.";
const REJECT_ERROR = "No pudimos registrar tu respuesta. Vuelve a intentarlo.";

/**
 * "No acepto la invitación" (contrato, sección 8): solo cuentas sin startup ni fondo con documentos pendientes. Ante 409 se oculta.
 * Rechazar cierra la sesión.
 */
export function RejectInvitation() {
  const { role, company_id, fund_id, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [suppress, setSuppress] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notAllowed, setNotAllowed] = useState(false);
  const inflight = useRef(false);

  if (role === "admin" || company_id || fund_id) return null;
  if (notAllowed) {
    return (
      <p role="alert" className="text-base text-text">
        {REJECT_NOT_ALLOWED}
      </p>
    );
  }

  const confirm = async () => {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    const res = await rejectInvitation(suppress);
    inflight.current = false;
    setBusy(false);
    if (res.ok === true) {
      await signOut();
      return;
    }
    if (res.reason === "session") redirectToLogin();
    else if (res.reason === "not_allowed") setNotAllowed(true);
    else setError(REJECT_ERROR);
  };

  return (
    <>
      <Button variant="danger" className="w-full" onClick={() => setOpen(true)}>
        No acepto la invitación
      </Button>
      <FormDialog
        size="narrow"
        busy={busy}
        open={open}
        onOpenChange={(o) => {
          if (busy) return;
          setOpen(o);
          setError(null);
        }}
        title="No aceptar la invitación"
        description="Se rechazan las invitaciones pendientes a este correo y se cierra tu sesión."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              Volver
            </Button>
            <Button variant="danger-solid" onClick={() => void confirm()} disabled={busy}>
              {busy ? "Guardando…" : "Rechazar y salir"}
            </Button>
          </>
        }
      >
        <Checkbox id="reject-suppress" label="No volver a invitarme" checked={suppress} onCheckedChange={(v) => setSuppress(v === true)} disabled={busy} />
        {error && (
          <p role="alert" className="text-base text-danger">
            {error}
          </p>
        )}
      </FormDialog>
    </>
  );
}
