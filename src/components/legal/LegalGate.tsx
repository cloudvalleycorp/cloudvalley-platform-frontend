import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/LoadingState";
import { RejectInvitation } from "@/components/legal/RejectInvitation";
import { AaipLegend, ExternalLegalLink, LegalCheck } from "@/components/legal/LegalParts";
import { useAuth } from "@/contexts/AuthContext";
import { redirectToLogin } from "@/lib/navigation";
import { LEGAL_CHANGED_MESSAGE, LEGAL_SAVE_ERROR, PRIVACY_NOTICE, acceptLegal, legalLinks, needsLegalGate, type LegalKey, type SessionLegal } from "@/lib/legal";

/**
 * Compuerta única de aceptación: solo con sesión, modo `required` y documentos pendientes. Al cargar con pendientes no se montan las rutas;
 * si aparecen a mitad de sesión se ocultan sin desmontarlas, para no perder lo escrito.
 */
export function LegalGate({ children }: { children: ReactNode }) {
  const { user, loading, legal } = useAuth();
  const blocked = !loading && !!user && needsLegalGate(legal);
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
      {blocked && legal && <LegalScreen legal={legal} />}
    </>
  );
}

function LegalScreen({ legal }: { legal: SessionLegal }) {
  const { signOut, applyLegalAcceptance, reloadLegal } = useAuth();
  const [checked, setChecked] = useState<Partial<Record<LegalKey, boolean>>>({});
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
      <form onSubmit={submit} className="w-full max-w-md space-y-5" aria-labelledby="legal-gate-title" noValidate>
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
          Si no aceptas, cierra sesión: no podrás usar la plataforma hasta aceptar. Para pedir la baja de tu cuenta o una copia de tus datos, escribe a{" "}
          <a href="mailto:team@cloudvalley.vc?subject=Baja%20de%20mi%20cuenta" className="text-foreground underline underline-offset-2 hover:no-underline">
            team@cloudvalley.vc
          </a>
          .
        </p>
      </form>
    </main>
  );
}
