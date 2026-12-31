import { useEffect, useRef } from "react";
import { loadTurnstile, TURNSTILE_ACTION_REGISTER, type TurnstileApi } from "@/lib/turnstile";

/**
 * Widget de Cloudflare Turnstile. Se monta solo en pantallas que lo piden (hoy /r). Para obtener un token nuevo (el token es de un solo uso)
 * quien lo usa cambia la `key` del componente: se desmonta, se quita el widget y se renderiza otro.
 * Estados hacia afuera: `onToken` (listo), `onExpire` (venció el token), `onError` (no cargó el script o falló el desafío).
 */
export function TurnstileWidget({
  siteKey,
  action = TURNSTILE_ACTION_REGISTER,
  onToken,
  onExpire,
  onError,
  onRendered,
  onInteractive,
}: {
  siteKey: string;
  /** Acción que el servidor exige al verificar el token: `register` (/r), `login` o `accept_invite`. */
  action?: string;
  onToken: (token: string) => void;
  onExpire: () => void;
  onError: () => void;
  /** El widget ya está en pantalla. */
  onRendered?: () => void;
  /** La casilla espera a la persona. */
  onInteractive?: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  // Las funciones van por ref: el widget se crea una sola vez y no depende de la identidad de los callbacks.
  const handlers = useRef({ onToken, onExpire, onError, onRendered, onInteractive });
  handlers.current = { onToken, onExpire, onError, onRendered, onInteractive };

  useEffect(() => {
    let cancelled = false;
    let api: TurnstileApi | null = null;
    let widgetId: string | null = null;
    loadTurnstile()
      .then((t) => {
        if (cancelled || !container.current) return;
        api = t;
        widgetId = t.render(container.current, {
          sitekey: siteKey,
          action,
          theme: "auto",
          callback: (token) => handlers.current.onToken(token),
          "expired-callback": () => handlers.current.onExpire(),
          "timeout-callback": () => handlers.current.onExpire(),
          "before-interactive-callback": () => handlers.current.onInteractive?.(),
          "error-callback": () => {
            handlers.current.onError();
            return true;
          },
        });
        handlers.current.onRendered?.();
      })
      .catch(() => {
        if (!cancelled) handlers.current.onError();
      });
    return () => {
      cancelled = true;
      if (api && widgetId !== null) {
        try {
          api.remove(widgetId);
        } catch {
          // el widget ya no existe: nada que limpiar
        }
      }
    };
  }, [siteKey, action]);

  return <div ref={container} data-testid="turnstile-widget" className="min-h-captcha" />;
}
