import { useCallback, useEffect, useRef, useState } from "react";
import {
  CAPTCHA_FAILED_MESSAGE,
  CAPTCHA_REQUIRED_MESSAGE,
  CAPTCHA_UNAVAILABLE_MESSAGE,
  loadCaptchaConfig,
  siteKeyFor,
  type CaptchaFlow,
  type CaptchaOutcome,
} from "@/lib/captchaChallenge";

/**
 * Estado del desafío de Turnstile para un flujo. Al montar consulta el GET público; sin `siteKey` no hay widget (interruptor apagado o
 * consulta fallida): el flujo no cambia y el script de Cloudflare no se carga.
 * `absorb(outcome)` devuelve true si la respuesta era del desafío (el llamador no debe tratarla como éxito ni como otro error).
 * Si el servidor responde `captcha_failed` sin que se conociera la clave (consulta fallida o caché vencido), se vuelve a consultar.
 * `renew()` descarta el token (es de un solo uso) y pide un widget nuevo.
 */
export function useCaptchaChallenge(flow: CaptchaFlow) {
  const [siteKey, setSiteKey] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [widgetFailed, setWidgetFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const siteKeyRef = useRef<string | null>(null);
  const alive = useRef(true);

  const refreshConfig = useCallback(async () => {
    const key = siteKeyFor(await loadCaptchaConfig(), flow);
    if (alive.current && key) {
      siteKeyRef.current = key;
      setSiteKey(key);
    }
  }, [flow]);

  useEffect(() => {
    alive.current = true;
    void refreshConfig();
    return () => {
      alive.current = false;
    };
  }, [refreshConfig]);

  const renew = useCallback(() => {
    setToken(null);
    setWidgetFailed(false);
    setWidgetKey((k) => k + 1);
  }, []);

  const absorb = useCallback(
    (outcome: CaptchaOutcome): boolean => {
      if (outcome.kind === "none") return false;
      if (outcome.kind === "failed") {
        if (siteKeyRef.current) {
          setNotice(CAPTCHA_FAILED_MESSAGE);
        } else {
          setNotice(CAPTCHA_REQUIRED_MESSAGE); // el servidor lo exige y aún no teníamos la clave
          void refreshConfig();
        }
      } else {
        setNotice(CAPTCHA_UNAVAILABLE_MESSAGE);
      }
      renew();
      return true;
    },
    [renew, refreshConfig],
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
  };
}

export type CaptchaChallenge = ReturnType<typeof useCaptchaChallenge>;
