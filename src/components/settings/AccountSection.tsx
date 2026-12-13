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

// "Tu cuenta" (D131): la persona elimina sola su cuenta y, si es dueña, su startup o su fondo. Sin copia de datos y sin pedidos por correo.
// Nada se da por hecho hasta el 2xx del servidor. Ningún botón es lleno: la pantalla ya tiene su acción principal y estas no deben competir con ella.

const DANGER = "border-danger text-danger hover:bg-danger-subtle hover:text-danger";

type Kind = "account" | "organization";

export function AccountSection({ headerAction }: { headerAction?: ReactNode }) {
  const { role, email, is_owner, company_id, fund_id, company_name, fund_name, signOut } = useAuth();
  const [open, setOpen] = useState<Kind | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DataFailure | null>(null);
  const [scheduled, setScheduled] = useState<{ date: string | null } | null>(null);

  const orgKind = is_owner && role === "user" && company_id ? "startup" : is_owner && role === "investor" && fund_id ? "fondo" : null;
  const orgName = (orgKind === "startup" ? company_name : fund_name)?.trim() || null;
  if (role === "admin" || !email) return null;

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
        await signOut();
        return;
      }
      setBusy(false);
      setError(res.reason);
      return;
    }
    const res = await deleteOrganization(typed);
    setBusy(false);
    if (res.ok === true) {
      setScheduled({ date: formatPurgeDate(res.purgeAt) });
      setOpen(null);
      setTyped("");
      return;
    }
    setError(res.reason);
  };

  const failure = error ? failureMessage(error) : null;

  return (
    <SectionCard title="Tu cuenta" action={headerAction} padding="md">
      <ul className="divide-y divide-border">
        <li className="flex flex-col gap-3 py-4 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-base text-text-secondary">
              Tu cuenta se desactiva ahora y tienes 30 días para recuperarla. Después se borran de forma definitiva tu perfil, tu correo, tu foto y tus conversaciones con el Asistente. Los datos de tu organización se conservan y dejan de mostrar tu nombre.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" className={`shrink-0 ${DANGER}`} onClick={() => setOpen("account")}>
            Eliminar mi cuenta
          </Button>
        </li>
        {orgKind && (
          <li className="flex flex-col gap-3 py-4 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              {scheduled ? (
                <p role="status" className="text-base text-text">
                  {orgKind === "startup" ? "La startup quedó desactivada." : "El fondo quedó desactivado."}{" "}
                  {scheduled.date ? `Sus datos se borran de forma definitiva el ${scheduled.date}.` : "Sus datos se borran de forma definitiva a los 30 días."}
                </p>
              ) : (
                <p className="text-base text-text-secondary">
                  {orgKind === "startup" ? "La startup" : "El fondo"} se desactiva para todas las personas y sus datos se borran de forma definitiva a los 30 días.
                </p>
              )}
            </div>
            {!scheduled && (
              <Button type="button" variant="outline" size="sm" className={`shrink-0 ${DANGER}`} onClick={() => setOpen("organization")}>
                {orgKind === "startup" ? "Eliminar la startup" : "Eliminar el fondo"}
              </Button>
            )}
          </li>
        )}
      </ul>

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
            <Button type="button" variant="destructive" onClick={() => void submit()} disabled={!matches || busy}>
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
          {open === "organization" && (
            <p className="text-text-secondary">Dentro de esos 30 días solo nuestro equipo puede reactivarla: escríbenos. Después no se puede recuperar.</p>
          )}
        </div>
        <FormField label={<>Para confirmar, escribe <strong className="font-semibold text-text select-all">{expected}</strong></>} htmlFor="account-confirm">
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
            disabled={busy}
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
            {failure.action === "team" && (
              <Link to="/settings#organizacion" onClick={close} className="underline underline-offset-2 hover:no-underline">
                Ir al equipo
              </Link>
            )}
          </p>
        )}
      </FormDialog>
    </SectionCard>
  );
}
