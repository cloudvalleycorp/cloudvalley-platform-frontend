import { PublicLegalLinks } from "@/components/legal/LegalParts";
import { useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { REQUEST_MAGIC_LINK_URL, useAuth } from "@/contexts/AuthContext";
import { Button, Card, TextField } from "@/components/ds";
import { LoadingState } from "@/components/LoadingState";
import { EMAIL_FORMAT_MESSAGE, isValidEmailFormat } from "@/lib/email";
import { CaptchaChallenge } from "@/components/CaptchaChallenge";
import { useCaptchaChallenge } from "@/hooks/useCaptchaChallenge";
import { readCaptchaOutcome } from "@/lib/captchaChallenge";
import { TURNSTILE_ACTION_LOGIN } from "@/lib/turnstile";
import { ACCOUNT_DELETED_FLAG, ACCOUNT_PURGE_KEY, formatPurgeDate } from "@/lib/dataAccount";
import { consumeNext, rememberNext, safeInternalPath } from "@/lib/navigation";
import { BrandHeader } from "@/components/brand/BrandHeader";
import { AuthShell } from "@/components/brand/AuthShell";

const COOLDOWN_SECONDS = 60;
// 429 `rate_limited` de request-magic-link (límite por hora y por conexión): no culpa a la persona ni dice si la cuenta existe.
const RATE_LIMITED_MESSAGE = "Recibimos muchas solicitudes de acceso desde esta conexión. Espera un rato, hasta una hora, y vuelve a intentarlo.";

export default function Login() {
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  const nextParam = params.get("next");
  const invalidLink = params.get("error") === "invalid_link";
  const invalidInviteCode = params.get("error") === "invite_code_invalid";
  // Redirecciones de verify-magic-link tras canjear un enlace de registro. Textos uniformes: no dicen el motivo de un rechazo.
  const signupError = params.get("error");
  const signupMessage =
    signupError === "signup_full"
      ? "Hoy se alcanzó el máximo de registros. Vuelve a intentarlo mañana."
      : signupError === "link_unavailable"
        ? "Este enlace no está disponible. Si necesitas ayuda, escríbenos desde Contacto."
        : signupError === "startup_name_taken"
          ? "Ya existe una startup con ese nombre. Abre de nuevo el enlace que recibiste y elige otro nombre."
          : null;
  // Aviso de un solo uso tras eliminar la cuenta (el cierre de sesión recarga la página).
  const [accountDeleted] = useState(() => {
    try {
      const v = sessionStorage.getItem(ACCOUNT_DELETED_FLAG) === "1";
      const at = sessionStorage.getItem(ACCOUNT_PURGE_KEY);
      sessionStorage.removeItem(ACCOUNT_DELETED_FLAG);
      sessionStorage.removeItem(ACCOUNT_PURGE_KEY);
      return v ? { date: formatPurgeDate(at) } : null;
    } catch {
      return null;
    }
  });
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [rateLimited, setRateLimited] = useState(false);
  // Turnstile solo si el servidor lo exige (interruptor en el servidor): sin `siteKey` el login funciona igual que siempre.
  const captcha = useCaptchaChallenge("login");

  // El destino viaja en ?next=; se recuerda hasta que el enlace mágico vuelva a la app (Index lo consume).
  useEffect(() => {
    rememberNext(nextParam);
  }, [nextParam]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  if (loading) return <LoadingState variant="fullScreen" />;
  // Con sesión, la raíz decide por rol (y descarta un destino de otro rol).
  if (user) {
    const dest = safeInternalPath(nextParam) ?? consumeNext();
    return <Navigate to={dest ? `/?next=${encodeURIComponent(dest)}` : "/"} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldown > 0 || submitting) return;
    if (!isValidEmailFormat(email)) {
      setEmailError(EMAIL_FORMAT_MESSAGE);
      return;
    }
    setSubmitting(true);
    setRateLimited(false);
    try {
      const payload: Record<string, string> = { email: email.trim() };
      if (captcha.token) payload.turnstile_token = captcha.token;
      // El destino viaja en el token para volver a él tras el enlace de acceso.
      const next = safeInternalPath(nextParam);
      if (next) payload.next = next;
      const res = await fetch(REQUEST_MAGIC_LINK_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        if (res.status === 429 && body?.code === "rate_limited") {
          // No se envió ningún correo: no se muestra el aviso de envío.
          if (captcha.siteKey) captcha.renew();
          setRateLimited(true);
          setSubmitting(false);
          return;
        }
        if (captcha.absorb(readCaptchaOutcome(res.status, body))) {
          // El servidor pidió (o rechazó) la verificación: no es un envío, no hay aviso de "enlace enviado" ni espera.
          setSubmitting(false);
          return;
        }
      } else if (captcha.siteKey) {
        captcha.renew(); // el token ya se usó: el siguiente envío pide uno nuevo
      }
    } catch {
      // Intencional: no diferenciar errores del backend al usuario.
    }
    setSubmitting(false);
    setSent(true);
    setCooldown(COOLDOWN_SECONDS);
  };

  return (
    <AuthShell>
      <BrandHeader asHeading tagline="Acceso con enlace mágico" />

        {accountDeleted && (
          <Card role="status" className="mb-4">
            {accountDeleted.date ? `Tu cuenta se eliminará el ${accountDeleted.date}. Si cambias de idea, entra con tu correo antes.` : "Tu cuenta se eliminará en 30 días. Si cambias de idea, entra con tu correo antes."}
          </Card>
        )}

        {invalidLink && (
          <Card className="mb-4">
            El enlace expiró o ya fue utilizado. Pide uno nuevo.
          </Card>
        )}

        {invalidInviteCode && (
          <Card role="alert" className="mb-4">
            El código de invitación no es válido o ya no está disponible. Si ya tienes cuenta, entra con tu correo. Si no, escríbenos y te ayudamos.
          </Card>
        )}

        {signupMessage && (
          <Card role="alert" className="mb-4">
            {signupMessage}
          </Card>
        )}

        {sent ? (
          <div className="space-y-4">
            <p className="text-base text-text text-center">
              Si tu correo está habilitado, vas a recibir un enlace de acceso en tu casilla en los próximos minutos.
            </p>
            <p className="text-xs text-text-secondary text-center">
              Si aún no tienes cuenta o no recibes el enlace,{" "}
              <a href="mailto:team@cloudvalley.vc?subject=Acceso%20a%20CloudValley" className="text-text underline underline-offset-2 hover:no-underline">
                escríbenos
              </a>
              .
            </p>
            <Button
              type="button"
              onClick={() => { setSent(false); }}
              disabled={cooldown > 0}
              size="lg"
              className="w-full"
            >
              {cooldown > 0 ? `Reenviar en ${cooldown}s` : "Enviar otro enlace"}
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <TextField
              label="Correo"
              type="email"
              placeholder="tu@email.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError(null);
              }}
              error={emailError ? <span role="alert">{emailError}</span> : undefined}
              required
              autoFocus
            />
            {rateLimited && (
              <p role="alert" className="text-xs text-danger">
                {RATE_LIMITED_MESSAGE}
              </p>
            )}
            <CaptchaChallenge challenge={captcha} action={TURNSTILE_ACTION_LOGIN} disabled={submitting} />
            <Button type="submit" variant="primary" size="lg" disabled={submitting || cooldown > 0 || captcha.waiting} className="w-full">
              {submitting
                ? "Enviando…"
                : cooldown > 0
                ? `Espera ${cooldown}s`
                : "Enviar enlace de acceso"}
            </Button>
            <p className="text-xs text-text-secondary text-center pt-2">
              Te enviamos un enlace a tu correo. Sin contraseña.
            </p>
          </form>
        )}
        <PublicLegalLinks contact className="mt-8" />
    </AuthShell>
  );
}
