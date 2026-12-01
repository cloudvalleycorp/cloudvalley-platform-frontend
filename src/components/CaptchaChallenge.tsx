import { TurnstileWidget } from "@/components/TurnstileWidget";
import { Button } from "@/components/ds";
import type { CaptchaChallenge as Challenge } from "@/hooks/useCaptchaChallenge";
import { CAPTCHA_WIDGET_FAILED_MESSAGE } from "@/lib/captchaChallenge";

/** Widget de Turnstile con sus estados (carga, falla con reintento, aviso del servidor). No renderiza nada si el servidor no lo exige. */
export function CaptchaChallenge({ challenge, action, disabled }: { challenge: Challenge; action: string; disabled?: boolean }) {
  if (!challenge.siteKey && !challenge.notice) return null;
  return (
    <div className="space-y-2" aria-busy={challenge.waiting && !challenge.widgetFailed ? true : undefined}>
      {challenge.notice ? (
        <p role="alert" className="text-xs text-danger">
          {challenge.notice}
        </p>
      ) : null}
      {challenge.siteKey ? (
        <div className={disabled ? "pointer-events-none opacity-60" : undefined}>
          <TurnstileWidget
            key={challenge.widgetKey}
            siteKey={challenge.siteKey}
            action={action}
            onToken={challenge.onToken}
            onExpire={challenge.onExpire}
            onError={challenge.onWidgetError}
          />
        </div>
      ) : null}
      {challenge.widgetFailed ? (
        <div className="space-y-2" role="alert">
          <p className="text-xs text-danger">{CAPTCHA_WIDGET_FAILED_MESSAGE}</p>
          <Button size="sm" onClick={challenge.renew}>
            Reintentar verificación
          </Button>
        </div>
      ) : null}
    </div>
  );
}
