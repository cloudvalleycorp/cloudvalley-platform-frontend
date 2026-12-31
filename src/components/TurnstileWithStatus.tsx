import { useEffect, useState } from "react";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { Button } from "@/components/ds";
import { CAPTCHA_WIDGET_FAILED_MESSAGE } from "@/lib/captchaChallenge";
import { resetTurnstileLoad } from "@/lib/turnstile";

export const CAPTCHA_SLOW_AFTER_MS = 10_000;
export const CAPTCHA_LOADING_MESSAGE = "Cargando verificación…";
export const CAPTCHA_CHECKBOX_MESSAGE = "Marca la casilla para continuar.";
export const CAPTCHA_NOT_LOADED_MESSAGE =
  "La verificación está tardando más de lo esperado. Revisa tu conexión o desactiva los bloqueadores y reintenta.";
export const CAPTCHA_STILL_RUNNING_MESSAGE = "La verificación sigue en curso. Si ves una casilla, márcala. Si no aparece, reintenta.";

/**
 * Widget de Turnstile que dice qué está pasando mientras no hay token. Quien lo usa cambia la `key` para pedir otro widget
 * (se reinician también el aviso y el contador). No relaja la verificación: solo informa y permite reintentar.
 */
export function TurnstileWithStatus({
  siteKey,
  action,
  hasToken,
  failed,
  disabled,
  onToken,
  onExpire,
  onError,
  onRetry,
}: {
  siteKey: string;
  action?: string;
  hasToken: boolean;
  failed: boolean;
  disabled?: boolean;
  onToken: (token: string) => void;
  onExpire: () => void;
  onError: () => void;
  onRetry: () => void;
}) {
  const [rendered, setRendered] = useState(false);
  const [interactive, setInteractive] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    setSlow(false);
    if (hasToken) setInteractive(false);
    if (hasToken || failed || interactive) return;
    const t = setTimeout(() => setSlow(true), CAPTCHA_SLOW_AFTER_MS);
    return () => clearTimeout(t);
  }, [hasToken, failed, interactive]);

  const retry = () => {
    resetTurnstileLoad();
    onRetry();
  };

  const retryButton = (
    <Button size="sm" onClick={retry}>
      Reintentar verificación
    </Button>
  );
  const status = hasToken || failed ? null : interactive ? CAPTCHA_CHECKBOX_MESSAGE : !slow ? CAPTCHA_LOADING_MESSAGE : rendered ? CAPTCHA_STILL_RUNNING_MESSAGE : CAPTCHA_NOT_LOADED_MESSAGE;

  return (
    <div className="w-full space-y-2">
      <div className={disabled ? "flex justify-center pointer-events-none opacity-60" : "flex justify-center"}>
        <TurnstileWidget
          siteKey={siteKey}
          action={action}
          onToken={onToken}
          onExpire={onExpire}
          onError={onError}
          onRendered={() => setRendered(true)}
          onInteractive={() => setInteractive(true)}
        />
      </div>
      <p role="status" className="text-xs text-text-secondary">
        {status}
      </p>
      {status && slow && !interactive ? retryButton : null}
      {failed ? (
        <div className="space-y-2" role="alert">
          <p className="text-xs text-danger">{CAPTCHA_WIDGET_FAILED_MESSAGE}</p>
          {retryButton}
        </div>
      ) : null}
    </div>
  );
}
