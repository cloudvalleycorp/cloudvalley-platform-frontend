import { useState } from "react";
import { AuthShell, AuthTitle, AuthLinks } from "@/components/brand/AuthShell";
import { BrandHeader } from "@/components/brand/BrandHeader";
import { ActionLink, Button } from "@/components/ds";
import { useAuth, type DeletedPending } from "@/contexts/AuthContext";
import { failureMessage, formatPurgeDate, restoreAccount } from "@/lib/dataAccount";

/** Cuenta eliminada por la propia persona, todavía dentro del plazo (D131): no entra de una vez. Se le dice cuándo la pidió y hasta cuándo puede recuperarla, y elige restaurarla o salir. */
export function RestoreAccountScreen({ pending }: { pending: DeletedPending }) {
  const { refreshSession, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const deletedOn = formatPurgeDate(pending.deletedAt);
  const until = formatPurgeDate(pending.purgeAfter);

  const restore = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await restoreAccount();
    if (res.ok === true) {
      // Con la sesión refrescada la compuerta ya no se muestra y sigue el flujo normal (nombre, términos, etc.).
      const ok = await refreshSession();
      setBusy(false);
      if (!ok) setError("Tu cuenta se restauró, pero no pudimos actualizar la sesión. Prueba de nuevo.");
      return;
    }
    setBusy(false);
    setError(res.reason === "session" ? "Tu sesión venció. Sal y vuelve a ingresar." : failureMessage(res.reason).text);
  };

  return (
    <AuthShell>
      <BrandHeader />
      <AuthTitle
        long
        title="Pediste eliminar tu cuenta"
        subtitle={
          <>
            {deletedOn ? `Lo pediste el ${deletedOn}. ` : "Lo pediste hace poco. "}
            {until ? `Puedes restaurarla hasta el ${until}.` : "Puedes restaurarla durante 30 días."} Después se borra de forma definitiva y ya no se puede recuperar.
          </>
        }
      />
      <p className="mb-4 text-base text-text-secondary text-center">
        {pending.membershipRevoked
          ? "Quitaron tu acceso a la organización. Si restauras tu cuenta, vuelves a tu perfil, pero sin la organización: para volver tendrán que invitarte de nuevo."
          : `Si la restauras, vuelves a tu perfil${pending.connectionsStayDisconnected ? ", pero tus conexiones con fondos siguen desconectadas y tendrás que pedirlas de nuevo" : ""}.`}{" "}
        Si tenías Google conectado, tendrás que volver a conectarlo.
      </p>
      {error && (
        <p role="alert" className="mb-3 text-base text-text text-center">
          {error}
        </p>
      )}
      <Button type="button" variant="primary" className="w-full" onClick={() => void restore()} loading={busy}>
        {error ? "Reintentar restauración" : "Restaurar mi cuenta"}
      </Button>
      <AuthLinks>
        <ActionLink asChild disabled={busy}>
          <button type="button" onClick={() => void signOut()}>Salir sin restaurar</button>
        </ActionLink>
      </AuthLinks>
    </AuthShell>
  );
}
