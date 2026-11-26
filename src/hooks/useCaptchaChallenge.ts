import { useCallback, useState } from "react";
import {
  CAPTCHA_FAILED_MESSAGE,
  CAPTCHA_REQUIRED_MESSAGE,
  CAPTCHA_UNAVAILABLE_MESSAGE,
  type CaptchaOutcome,
} from "@/lib/captchaChallenge";

/**
 * Estado del desafío de Turnstile. Sin `siteKey` no hay widget (interruptor apagado o aún no exigido): el flujo no cambia.
 * `absorb(outcome)` devuelve true si la respuesta era del desafío (el llamador no debe tratarla como éxito ni como otro error).
 * `renew()` descarta el token (es de un solo uso) y pide un widget nuevo.
 */
export function useCaptchaChallenge(initialSiteKey?: string | null) {
  const [siteKey, setSiteKey] = useState<string | null>(initialSiteKey?.trim() || null);
  const [token, setToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [widgetFailed, setWidgetFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const renew = useCallback(() => {
    setToken(null);
    setWidgetFailed(false);
    setWidgetKey((k) => k + 1);
  }, []);

  const absorb = useCallback(
    (outcome: CaptchaOutcome): boolean => {
      if (outcome.kind === "none") return false;
      if (outcome.kind === "required") {
        setSiteKey(outcome.siteKey);
        setNotice(CAPTCHA_REQUIRED_MESSAGE);
      } else {
        setNotice(outcome.kind === "failed" ? CAPTCHA_FAILED_MESSAGE : CAPTCHA_UNAVAILABLE_MESSAGE);
      }
      renew();
      return true;
    },
    [renew],
  );

  return {
    siteKey,
    token,
    widgetKey,
    widgetFailed,
    notice,
    /** Hay desafío activo y todavía no hay token: el envío debe esperar. */
    waiting: !!siteKey && !token,
    onToken: useCallback((t: string) => {
      setToken(t);
      setWidgetFailed(false);
      setNotice(null);
    }, []),
    onExpire: useCallback(() => setToken(null), []),
    onWidgetError: useCallback(() => {
      setToken(null);
      setWidgetFailed(true);
    }, []),
    renew,
    absorb,
    /** El servidor ya indicó la clave (p. ej. en la vista previa): muestra el widget de entrada, sin aviso. */
    offer: useCallback((key: string | null | undefined) => {
      const k = key?.trim();
      if (k) setSiteKey(k);
    }, []),
    clearNotice: useCallback(() => setNotice(null), []),
  };
}

export type CaptchaChallenge = ReturnType<typeof useCaptchaChallenge>;
