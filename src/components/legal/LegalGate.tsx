import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ActionLink, Button, Checkbox, TextField } from "@/components/ds";
import { BrandHeader } from "@/components/brand/BrandHeader";
import { AuthShell, AuthTitle, AuthLinks } from "@/components/brand/AuthShell";
import { LoadingState } from "@/components/LoadingState";
import { useAuth } from "@/contexts/AuthContext";
import { redirectToLogin } from "@/lib/navigation";
import { AcceptTermsLabel } from "@/components/legal/LegalParts";
import { RestoreAccountScreen } from "@/components/legal/RestoreAccountScreen";
import { saveOwnName } from "@/lib/ownName";
import { LEGAL_CHANGED_MESSAGE, LEGAL_SAVE_ERROR, acceptLegal, legalLinks, needsLegalGate, TERMS_REQUIRED_EVENT, type LegalKey, type SessionLegal } from "@/lib/legal";
import { BrandName } from "@/components/brand/BrandName";

/**
 * Compuerta única de aceptación: solo con sesión, modo `required` y documentos pendientes. Al cargar con pendientes no se montan las rutas;
 * si aparecen a mitad de sesión se ocultan sin desmontarlas, para no perder lo escrito. A una cuenta sin nombre se lo pide aquí mismo (D128):
 * la persona completa sus datos y acepta en un solo paso, ya con el correo comprobado.
 */
export function LegalGate({ children }: { children: ReactNode }) {
  const { user, loading, legal, reloadLegal, role, user_id, full_name, deletedPending, sessionUnavailable } = useAuth();
  const [stateFailed, setStateFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const termsPending = !loading && !!user && needsLegalGate(legal);
  // Toda cuenta (salvo admin) sin nombre pasa primero por "Completa tu cuenta", tenga o no términos pendientes y con el modo legal que sea.
  const needsName = !loading && !!user && !!user_id && role !== "admin" && !full_name?.trim();
  const pendingGate = termsPending || needsName;
  // D122: el servidor rechazó una escritura por falta de aceptación. Se relee el estado; si no llega, se ofrece reintentar o salir.
  const reload = useRef(reloadLegal);
  reload.current = reloadLegal;
  const refresh = useCallback(async () => {
    setRetrying(true);
    const ok = await reload.current();
    setRetrying(false);
    setStateFailed(!ok);
  }, []);
  useEffect(() => {
    const onRequired = () => void refresh();
    window.addEventListener(TERMS_REQUIRED_EVENT, onRequired);
    return () => window.removeEventListener(TERMS_REQUIRED_EVENT, onRequired);
  }, [refresh]);
  const unavailable = !loading && !!user && stateFailed && !pendingGate;
  const restoring = !loading && !!user && !!deletedPending;
  const blocked = pendingGate || unavailable || restoring;
  const mounted = useRef(false);
  useEffect(() => {
    if (!loading && user && !blocked) mounted.current = true;
    if (!user) mounted.current = false;
  }, [loading, user, blocked]);

  // Mientras no se sabe si hay pendientes no se montan las rutas: así una página que lee un token del enlace no lo consume y luego se desmonta.
  if (loading) return <LoadingState variant="fullScreen" />;
  // Sin saber si hay sesión no se montan las rutas: mandarían a ingresar y se volvería a lo mismo.
  if (sessionUnavailable) return <SessionUnavailable />;

  const keep = !blocked || mounted.current;
  return (
    <>
      {keep && (
        <div className={blocked ? "hidden" : "contents"} {...(blocked ? { inert: "", "aria-hidden": true } : {})}>
          {children}
        </div>
      )}
      {restoring && deletedPending && <RestoreAccountScreen pending={deletedPending} />}
      {!restoring && pendingGate && <LegalScreen legal={termsPending ? legal : null} />}
      {!restoring && unavailable && <LegalUnavailable onRetry={() => void refresh()} busy={retrying} />}
    </>
  );
}

function SessionUnavailable() {
  return (
    <AuthShell>
      <BrandHeader />
      <div role="alert" className="space-y-4">
        <AuthTitle long title="No pudimos comprobar tu sesión" subtitle="Puede ser un problema pasajero. Vuelve a intentarlo en unos segundos." />
        <Button variant="primary" size="lg" className="w-full" onClick={() => window.location.reload()}>
          Reintentar
        </Button>
        <AuthLinks>
          <ActionLink asChild>
            <a href="mailto:team@cloudvalley.vc">Escríbenos</a>
          </ActionLink>
        </AuthLinks>
      </div>
    </AuthShell>
  );
}

function LegalUnavailable({ onRetry, busy }: { onRetry: () => void; busy: boolean }) {
  const { signOut } = useAuth();
  return (
    <AuthShell>
      <BrandHeader />
      <div role="alert" className="space-y-4">
        <AuthTitle
          long
          title="No pudimos cargar las condiciones"
          subtitle={<>Para seguir usando <BrandName /> tienes que aceptar los términos y no pudimos traerlos. Vuelve a intentarlo.</>}
        />
        <Button variant="primary" size="lg" className="w-full" onClick={onRetry} disabled={busy}>
          {busy ? "Cargando…" : "Reintentar"}
        </Button>
        <AuthLinks>
          <ActionLink asChild>
            <button type="button" onClick={() => void signOut()}>
              No soy yo
            </button>
          </ActionLink>
        </AuthLinks>
      </div>
    </AuthShell>
  );
}

function LegalScreen({ legal }: { legal: SessionLegal | null | undefined }) {
  const { applyLegalAcceptance, reloadLegal, user_id, full_name, email, refreshSession, signOut } = useAuth();
  // Se decide al abrir la pantalla: no cambia mientras la persona escribe.
  const [asksName] = useState(() => !full_name?.trim() && !!user_id);
  const [name, setName] = useState("");
  const [checked, setChecked] = useState<Partial<Record<LegalKey, boolean>>>({});
  // Novedades por correo: casilla aparte, opcional y sin marcar (D120). Sin ella no se puede escribir novedades a esa persona.
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const inflight = useRef(false);
  // Sin términos pendientes la pantalla es solo el nombre.
  const pending = legal?.pending ?? [];
  const links = legalLinks(legal ?? {});
  const privacy = links[1];
  const ready = pending.every((p) => checked[p.key]) && (!asksName || !!name.trim());
  const showMarketing = pending.length > 0 && !!legal?.marketing_label && legal.marketing_opt_in !== true;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNameError(null);
    if (!legal || pending.length === 0) {
      // Sin términos: el nombre va por el camino de siempre (manage-users) y la sesión se refresca.
      const saved = user_id ? await saveOwnName(user_id, name.trim()) : null;
      inflight.current = false;
      setBusy(false);
      if (saved?.status === 401) return redirectToLogin();
      if (saved?.ok === true) {
        await refreshSession();
        return;
      }
      setNameError(saved?.status === 400 ? "Escribe un nombre y apellido válidos." : null);
      if (saved?.status !== 400) setError(LEGAL_SAVE_ERROR);
      return;
    }
    const versions: Record<string, string> = Object.fromEntries(pending.map((p) => [p.key, p.version]));
    if (legal.privacy?.version) versions.privacy = legal.privacy.version;
    const res = await acceptLegal({ accepted: pending.map((p) => p.key), versions, ...(showMarketing ? { marketing } : {}), ...(asksName ? { full_name: name.trim() } : {}) });
    inflight.current = false;
    setBusy(false);
    if (res.ok === true) {
      // El nombre viaja en el mismo POST; el JWT conserva el nombre viejo hasta refrescar la sesión.
      applyLegalAcceptance(res.pending, res.marketingOptIn);
      if (asksName) await refreshSession();
      return;
    }
    if (res.reason === "session") {
      redirectToLogin();
      return;
    }
    if (res.reason === "invalid_name") {
      // Las marcas se conservan: solo se corrige el nombre.
      setNameError("Escribe un nombre y apellido válidos.");
      return;
    }
    if (res.reason === "error") {
      setError(LEGAL_SAVE_ERROR);
      return;
    }
    // La versión o el modo cambiaron: se relee la sesión y se revisa de nuevo desde cero.
    const reloaded = await reloadLegal();
    if (!reloaded) {
      setError(LEGAL_SAVE_ERROR);
      return;
    }
    setChecked({});
    setMarketing(false);
    setError(res.reason === "changed" ? LEGAL_CHANGED_MESSAGE : null);
  };

  const termsDoc = pending.find((p) => p.key === "terms");
  const termsUrl = termsDoc?.url?.startsWith("https://") ? termsDoc.url : links[0].url;
  return (
    <AuthShell>
      <BrandHeader />
      <AuthTitle
        id="legal-gate-title"
        title={asksName ? "Completa tu cuenta" : "Antes de continuar"}
        subtitle={asksName ? <>Entraste con {email ?? "tu cuenta"}.</> : "Acepta los términos para seguir usando la plataforma."}
      />
      <form onSubmit={submit} className="space-y-4" aria-labelledby="legal-gate-title" noValidate>
        {asksName && (
          <TextField id="legal-name" label="Nombre y apellido" autoComplete="name" placeholder="Ana Pérez" maxLength={100} value={name} onChange={(e) => { setName(e.target.value); setNameError(null); }} error={nameError ? <span role="alert">{nameError}</span> : undefined} disabled={busy} autoFocus />
        )}
        {pending.map((p) => (
          <Checkbox
            key={p.key}
            id={`legal-${p.key}`}
            checked={!!checked[p.key]}
            onCheckedChange={(v) => setChecked((c) => ({ ...c, [p.key]: v === true }))}
            disabled={busy}
            label={
              p.key === "terms" ? (
                <AcceptTermsLabel termsUrl={termsUrl} privacyUrl={privacy.url} />
              ) : (
                // Documento distinto de los términos (p. ej. el DPA): se muestra su propio texto y su enlace, no el de términos y privacidad.
                <>
                  {p.label}{" "}
                  {p.url?.startsWith("https://") && (
                    <a href={p.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                      Ver documento
                    </a>
                  )}
                </>
              )
            }
          />
        ))}
        {showMarketing && (
          <Checkbox id="legal-marketing" checked={marketing} onCheckedChange={(v) => setMarketing(v === true)} disabled={busy} label={legal?.marketing_label} />
        )}
        {error && (
          <p role="alert" className="text-base text-danger">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!ready || busy}>
          {busy ? "Guardando…" : error === LEGAL_SAVE_ERROR ? "Reintentar" : asksName && pending.length > 0 ? "Crear mi cuenta" : "Continuar"}
        </Button>
      </form>
      <AuthLinks>
        <ActionLink asChild disabled={busy}>
          <button type="button" onClick={() => void signOut()} disabled={busy}>
            No soy yo
          </button>
        </ActionLink>
      </AuthLinks>
    </AuthShell>
  );
}
