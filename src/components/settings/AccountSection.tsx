import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormDialog } from "@/components/FormDialog";
import { FormField } from "@/components/FormField";
import { SectionCard } from "@/components/SectionCard";
import { useAuth } from "@/contexts/AuthContext";
import {
  ACCOUNT_DELETED_FLAG,
  ACCOUNT_PURGE_KEY,
  deleteOrganization,
  deleteOwnAccount,
  failureMessage,
  formatPurgeDate,
  type DataFailure,
} from "@/lib/dataAccount";

// Borrados (D131): la persona elimina sola su cuenta ("Tu cuenta", pestaña Mi cuenta) y, si es dueña, su startup o su fondo
// ("Zona de peligro", pestaña de la organización, ADR-0088). Sin copia de datos y sin pedidos por correo.
// Nada se da por hecho hasta el 2xx del servidor. Ningún botón es lleno: la pantalla ya tiene su acción principal y estas no deben competir con ella.

const DANGER = "border-danger text-danger hover:bg-danger-subtle hover:text-danger";

type Kind = "account" | "organization";

export type DeletedOrganization = { kind: "startup" | "fondo"; date: string | null };

export function AccountSection({
  kind,
  headerAction,
  onOrganizationDeleted,
}: {
  kind: Kind;
  headerAction?: ReactNode;
  /** El aviso de "quedó desactivada" lo muestra Configuración: no se pierde al cambiar de pestaña. */
  onOrganizationDeleted?: (deleted: DeletedOrganization) => void;
}) {
  const { role, email, is_owner, company_id, fund_id, company_name, fund_name, signOut } = useAuth();
  const [open, setOpen] = useState<Kind | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DataFailure | null>(null);

  const orgKind = is_owner && role === "user" && company_id ? "startup" : is_owner && role === "investor" && fund_id ? "fondo" : null;
  const orgName = (orgKind === "startup" ? company_name : fund_name)?.trim() || null;
  if (role === "admin" || !email) return null;
  if (kind === "organization" && !orgKind) return null;

  const expected = open === "organization" ? orgName ?? "" : email;
  // Coincidencia exacta: mayúsculas, tildes y espacios cuentan; no se recorta nada en silencio.
  const matches = !!expected && typed === expected;
  const close = () => {
    if (busy) return;
    setOpen(null);
    setTyped("");
    setError(null);
  };

  const submit = async () => {
    if (!matches || busy || !open) return;
    setBusy(true);
    setError(null);
    if (open === "account") {
      const res = await deleteOwnAccount(typed);
      if (res.ok === true) {
        try {
          sessionStorage.setItem(ACCOUNT_DELETED_FLAG, "1");
          if (res.purgeAt) sessionStorage.setItem(ACCOUNT_PURGE_KEY, res.purgeAt);
        } catch {
          // sin sessionStorage el aviso no se muestra; la cuenta ya se eliminó igual
        }
        try {
          await signOut();
        } catch {
          // la cuenta ya se eliminó: se avisa en pantalla y se ofrece volver a ingresar, sin dejar el error sin capturar
          setError("signout_failed");
        } finally {
          setBusy(false);
        }
        return;
      }
      setBusy(false);
      setError(res.reason);
      return;
    }
    const res = await deleteOrganization(typed);
    setBusy(false);
    if (res.ok === true) {
      setOpen(null);
      setTyped("");
      if (orgKind) onOrganizationDeleted?.({ kind: orgKind, date: formatPurgeDate(res.purgeAt) });
      return;
    }
    setError(res.reason);
  };

  const failure = error ? failureMessage(error) : null;

  return (
    <SectionCard title={kind === "account" ? "Tu cuenta" : "Zona de peligro"} action={headerAction} padding="md">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 text-base text-text-secondary">
          {kind === "account"
            ? "Tu cuenta se desactiva ahora y tienes 30 días para recuperarla. Después se borran de forma definitiva tu perfil, tu correo, tu foto y tus conversaciones con el Asistente. Los datos de tu organización se conservan y dejan de mostrar tu nombre."
            : `${orgKind === "startup" ? "La startup" : "El fondo"} se desactiva para todas las personas y sus datos se borran de forma definitiva a los 30 días.`}
        </p>
        <Button type="button" variant="outline" size="sm" className={`shrink-0 ${DANGER}`} onClick={() => setOpen(kind)}>
          {kind === "account" ? "Eliminar mi cuenta" : orgKind === "startup" ? "Eliminar la startup" : "Eliminar el fondo"}
        </Button>
      </div>

      <FormDialog
        size="narrow"
        busy={busy}
        open={open !== null}
        onOpenChange={(o) => !o && close()}
        title={open === "organization" ? (orgKind === "startup" ? "Eliminar la startup" : "Eliminar el fondo") : "Eliminar mi cuenta"}
        description={null}
        footer={
          <>
            <Button type="button" variant="ghost" onClick={close} disabled={busy}>
              Cancelar
            </Button>
            <Button type="button" variant="destructive" onClick={() => void submit()} disabled={!matches || busy || error === "signout_failed"}>
              {busy ? "Eliminando…" : "Eliminar"}
            </Button>
          </>
        }
      >
        <div className="text-base space-y-2">
          <p className="font-medium">Qué pasa</p>
          {open === "organization" ? (
            <ul className="list-disc pl-5 text-text-secondary space-y-1">
              <li>{orgKind === "startup" ? "La startup se desactiva" : "El fondo se desactiva"} para todas las personas.</li>
              <li>Sus datos se borran de forma definitiva a los 30 días.</li>
              <li>Tu cuenta personal se conserva.</li>
            </ul>
          ) : (
            <ul className="list-disc pl-5 text-text-secondary space-y-1">
              <li>Se cierra tu sesión ahora.</li>
              <li>Se borra de forma definitiva en 30 días. Hasta entonces puedes recuperarla entrando con tu correo.</li>
              <li>Tu conexión de Google no se restablece.</li>
              <li>Los datos de tu organización se conservan, sin tu nombre.</li>
            </ul>
          )}
          {open === "organization" && !orgName && (
            <p role="alert" className="text-danger">No pudimos leer el nombre de {orgKind === "startup" ? "la startup" : "el fondo"}, así que no se puede confirmar aquí. Escríbenos y lo resolvemos.</p>
          )}
          {open === "organization" && (
            <p className="text-text-secondary">Dentro de esos 30 días solo nuestro equipo puede reactivarla: escríbenos. Después no se puede recuperar.</p>
          )}
        </div>
        <FormField label={<>Para confirmar, escribe <strong className="font-medium text-text select-all">{expected}</strong></>} htmlFor="account-confirm">
          <Input
            id="account-confirm"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setError(null);
            }}
            disabled={busy || error === "signout_failed"}
            className="h-control-touch"
          />
        </FormField>
        {failure && (
          <p role="alert" className="text-base text-danger">
            {failure.text}{" "}
            {failure.action === "login" && (
              <button type="button" onClick={() => void signOut()} className="underline underline-offset-2 hover:no-underline">
                Ir a ingresar
              </button>
            )}
            {failure.action === "home" && (
              // La cuenta ya no existe: no se repite el cierre de sesión que falló, se navega directo.
              <button type="button" onClick={() => window.location.assign("/login")} className="underline underline-offset-2 hover:no-underline">
                Ir al inicio
              </button>
            )}
            {failure.action === "team" && (
              <Link to="/settings?block=members" onClick={close} className="underline underline-offset-2 hover:no-underline">
                Ir al equipo
              </Link>
            )}
          </p>
        )}
      </FormDialog>
    </SectionCard>
  );
}
