import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/LoadingState";
import { DataRequestList } from "@/components/legal/DataRequests";
import { RejectInvitation } from "@/components/legal/RejectInvitation";
import { AaipLegend, ExternalLegalLink, LegalCheck } from "@/components/legal/LegalParts";
import { useAuth } from "@/contexts/AuthContext";
import { redirectToLogin } from "@/lib/navigation";
import { LEGAL_CHANGED_MESSAGE, LEGAL_SAVE_ERROR, PRIVACY_NOTICE, acceptLegal, legalLinks, needsLegalGate, TERMS_REQUIRED_EVENT, type LegalKey, type SessionLegal } from "@/lib/legal";

/**
 * Compuerta única de aceptación: solo con sesión, modo `required` y documentos pendientes. Al cargar con pendientes no se montan las rutas;
 * si aparecen a mitad de sesión se ocultan sin desmontarlas, para no perder lo escrito.
 */
export function LegalGate({ children }: { children: ReactNode }) {
  const { user, loading, legal, reloadLegal } = useAuth();
  const [stateFailed, setStateFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const pendingGate = !loading && !!user && needsLegalGate(legal);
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
  const blocked = pendingGate || unavailable;
  const mounted = useRef(false);
  useEffect(() => {
    if (!loading && user && !blocked) mounted.current = true;
    if (!user) mounted.current = false;
  }, [loading, user, blocked]);

  // Mientras no se sabe si hay pendientes no se montan las rutas: así una página que lee un token del enlace no lo consume y luego se desmonta.
  if (loading) return <LoadingState variant="fullScreen" />;

  const keep = !blocked || mounted.current;
  return (
    <>
      {keep && (
        <div className={blocked ? "hidden" : "contents"} {...(blocked ? { inert: "", "aria-hidden": true } : {})}>
          {children}
        </div>
      )}
      {pendingGate && legal && <LegalScreen legal={legal} />}
      {unavailable && <LegalUnavailable onRetry={() => void refresh()} busy={retrying} />}
    </>
  );
}

function LegalUnavailable({ onRetry, busy }: { onRetry: () => void; busy: boolean }) {
  const { signOut } = useAuth();
  return (
    <main className="min-h-screen bg-background px-6 py-10 flex items-center justify-center">
      <div role="alert" className="w-full max-w-md space-y-4 text-center">
        <h1 className="text-2xl font-medium tracking-tight text-foreground">No pudimos cargar las condiciones</h1>
        <p className="text-sm text-muted-foreground">Para seguir usando CloudValley tienes que aceptar los términos y no pudimos traerlos. Vuelve a intentarlo.</p>
        <div className="flex flex-col sm:flex-row justify-center gap-2">
          <Button type="button" className="min-h-11" onClick={onRetry} disabled={busy}>
            {busy ? "Cargando…" : "Reintentar"}
          </Button>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void signOut()}>
            Cerrar sesión
          </Button>
        </div>
      </div>
    </main>
  );
}

function LegalScreen({ legal }: { legal: SessionLegal }) {
  const { signOut, applyLegalAcceptance, reloadLegal } = useAuth();
  const [checked, setChecked] = useState<Partial<Record<LegalKey, boolean>>>({});
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showData, setShowData] = useState(false);
  const inflight = useRef(false);
  const links = legalLinks(legal);
  const privacy = links[1];
  // Quien ya aceptó recibir novedades no vuelve a ver la casilla: no se le cambia sin que lo pida.
  const showMarketing = !!legal.marketing_label && legal.marketing_opt_in !== true;
  const ready = legal.pending.every((p) => checked[p.key]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    const versions: Record<string, string> = Object.fromEntries(legal.pending.map((p) => [p.key, p.version]));
    if (legal.privacy?.version) versions.privacy = legal.privacy.version;
    const res = await acceptLegal({ accepted: legal.pending.map((p) => p.key), versions, ...(showMarketing ? { marketing } : {}) });
    inflight.current = false;
    setBusy(false);
    if (res.ok === true) {
      applyLegalAcceptance(res.pending, res.marketingOptIn);
      return;
    }
    if (res.reason === "session") {
      redirectToLogin();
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
    setError(res.reason === "changed" ? LEGAL_CHANGED_MESSAGE : null);
  };

  return (
    <main className="min-h-screen bg-background px-6 py-10 flex items-start sm:items-center justify-center">
      <div className="w-full max-w-md">
      <form onSubmit={submit} className="space-y-5" aria-labelledby="legal-gate-title" noValidate>
        <div className="space-y-2">
          <h1 id="legal-gate-title" className="text-2xl font-medium tracking-tight text-foreground">
            Antes de continuar
          </h1>
          <p className="text-sm text-muted-foreground">
            {legal.privacy?.label || PRIVACY_NOTICE} <ExternalLegalLink link={privacy} />
          </p>
        </div>
        <div className="space-y-4">
          {legal.pending.map((p) => (
            <LegalCheck
              key={p.key}
              id={`legal-${p.key}`}
              label={p.label}
              checked={!!checked[p.key]}
              onChange={(v) => setChecked((c) => ({ ...c, [p.key]: v }))}
              disabled={busy}
              link={{ label: p.key === "terms" ? "Términos y condiciones" : "Acuerdo de tratamiento de datos", url: p.url?.startsWith("https://") ? p.url : links[0].url }}
            />
          ))}
          {showMarketing && (
            <div className="border-t border-border pt-4">
              <LegalCheck id="legal-marketing" label={legal.marketing_label as string} checked={marketing} onChange={setMarketing} disabled={busy} />
            </div>
          )}
        </div>
        <AaipLegend />
        {error && (
          <p role="alert" className="text-sm text-destructive-dark">
            {error}
          </p>
        )}
        <div className="flex flex-col sm:flex-row gap-2">
          <Button type="submit" className="min-h-11 flex-1" disabled={!ready || busy}>
            {busy ? "Guardando…" : error === LEGAL_SAVE_ERROR ? "Reintentar" : "Aceptar y continuar"}
          </Button>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void signOut()} disabled={busy}>
            Cerrar sesión
          </Button>
        </div>
        {legal.pending.some((x) => x.key === "terms") && <RejectInvitation />}
        <p className="text-xs text-muted-foreground" data-testid="legal-decline">
          Si no aceptas, cierra sesión: no podrás usar la plataforma hasta aceptar.
        </p>
      </form>
      <div className="mt-2">
        <Button type="button" variant="link" className="min-h-11 px-0" aria-expanded={showData} onClick={() => setShowData((v) => !v)}>
          Tus datos: eliminar tu cuenta o pedir una copia
        </Button>
        {showData && <DataRequestList />}
      </div>
      </div>
    </main>
  );
}
