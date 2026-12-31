import { TurnstileWithStatus } from "@/components/TurnstileWithStatus";
import type { CaptchaChallenge as Challenge } from "@/hooks/useCaptchaChallenge";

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
        <TurnstileWithStatus
          key={challenge.widgetKey}
          siteKey={challenge.siteKey}
          action={action}
          hasToken={!!challenge.token}
          failed={challenge.widgetFailed}
          disabled={disabled}
          onToken={challenge.onToken}
          onExpire={challenge.onExpire}
          onError={challenge.onWidgetError}
          onRetry={challenge.renew}
        />
      ) : null}
    </div>
  );
}
