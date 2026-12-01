import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ds";
import { loadTurnstile } from "@/lib/turnstile";

// Widget de Cloudflare Turnstile para que el admin verifique la clave del sitio (action `admin_verify`, distinta de `register`).
// La clave del sitio es pública. El token que entrega es de un solo uso: lo valida el servidor con `verify_turnstile`.

export const TURNSTILE_ADMIN_ACTION = "admin_verify";

export function TurnstileWidget({ siteKey, onToken, resetSignal = 0 }: { siteKey: string; onToken: (token: string | null) => void; resetSignal?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useEffect(() => {
    let cancelled = false;
    setError(null);
    loadTurnstile()
      .then((api) => {
        if (cancelled || !host.current) return;
        widgetId.current = api.render(host.current, {
          sitekey: siteKey,
          action: TURNSTILE_ADMIN_ACTION,
          callback: (token: string) => onTokenRef.current(token),
          "expired-callback": () => onTokenRef.current(null),
          "error-callback": () => {
            onTokenRef.current(null);
            setError("El widget no pudo resolverse. Revisa que la clave del sitio sea la correcta y que el dominio esté permitido en Cloudflare.");
          },
        });
      })
      .catch(() => !cancelled && setError("No pudimos cargar Turnstile desde Cloudflare. Revisa tu conexión y prueba de nuevo."));
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey, attempt]);

  // El token es de un solo uso: tras un intento (bien o mal) el padre pide un widget nuevo.
  useEffect(() => {
    if (resetSignal > 0 && widgetId.current && window.turnstile) {
      window.turnstile.reset(widgetId.current);
      onTokenRef.current(null);
    }
  }, [resetSignal]);

  return (
    <div>
      <div ref={host} data-testid="turnstile-host" />
      {error && (
        <div role="alert" className="text-base text-danger space-y-2">
          <p>{error}</p>
          <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>
            Reintentar
          </Button>
        </div>
      )}
    </div>
  );
}
