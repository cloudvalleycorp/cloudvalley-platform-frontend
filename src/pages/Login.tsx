import { PublicLegalLinks } from "@/components/legal/LegalParts";
import { useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { REQUEST_MAGIC_LINK_URL, useAuth } from "@/contexts/AuthContext";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/LoadingState";
import { EMAIL_FORMAT_MESSAGE, isValidEmailFormat } from "@/lib/email";
import { planContactMailto } from "@/lib/plans";
import { CaptchaChallenge } from "@/components/CaptchaChallenge";
import { useCaptchaChallenge } from "@/hooks/useCaptchaChallenge";
import { readCaptchaOutcome } from "@/lib/captchaChallenge";
import { TURNSTILE_ACTION_LOGIN } from "@/lib/turnstile";
import { consumeNext, rememberNext, safeInternalPath } from "@/lib/navigation";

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
        ? "Este enlace no está disponible. Si necesitas ayuda, escribe a team@cloudvalley.vc."
        : signupError === "startup_name_taken"
          ? "Ya existe una startup con ese nombre. Abre de nuevo el enlace que recibiste y elige otro nombre."
          : null;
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
    <div className="min-h-screen flex items-center justify-center bg-background px-6">
      <div className="w-full max-w-sm">
        <div className="text-center mb-12">
          <img src="/logo.svg" alt="" className="h-12 w-12 mx-auto mb-4" />
          <h1 className="text-3xl font-medium tracking-tight">CloudValley</h1>
          <p className="mt-2 text-sm text-muted-foreground">Acceso con enlace mágico</p>
        </div>

        {invalidLink && (
          <div className="mb-4 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">
            El enlace expiró o ya fue utilizado. Pide uno nuevo.
          </div>
        )}

        {invalidInviteCode && (
          <div role="alert" className="mb-4 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">
            El código de invitación no es válido o ya no está disponible. Si ya tienes cuenta, entra con tu correo. Si no, escríbenos y te ayudamos.
          </div>
        )}

        {signupMessage && (
          <div role="alert" className="mb-4 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">
            {signupMessage}
          </div>
        )}

        {sent ? (
          <div className="space-y-4 animate-fade-in">
            <p className="text-sm text-foreground text-center">
              Si tu correo está habilitado, vas a recibir un enlace de acceso en tu casilla en los próximos minutos.
            </p>
            <p className="text-xs text-muted-foreground text-center">
              Si aún no tienes cuenta o no recibes el enlace, escríbenos a{" "}
              <a href="mailto:team@cloudvalley.vc" className="text-foreground underline underline-offset-2 hover:no-underline">
                team@cloudvalley.vc
              </a>
              .
            </p>
            <Button
              type="button"
              onClick={() => { setSent(false); }}
              disabled={cooldown > 0}
              variant="outline"
              className="w-full h-11"
            >
              {cooldown > 0 ? `Reenviar en ${cooldown}s` : "Enviar otro enlace"}
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-3">
            <Input
              type="email"
              placeholder="tu@email.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError(null);
              }}
              aria-label="Correo"
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? "login-email-error" : undefined}
              required
              autoFocus
              className="h-11"
            />
            {emailError && (
              <p id="login-email-error" role="alert" className="text-xs text-destructive-dark">
                {emailError}
              </p>
            )}
            {rateLimited && (
              <p role="alert" className="text-xs text-destructive-dark">
                {RATE_LIMITED_MESSAGE}
              </p>
            )}
            <CaptchaChallenge challenge={captcha} action={TURNSTILE_ACTION_LOGIN} disabled={submitting} />
            <Button type="submit" disabled={submitting || cooldown > 0 || captcha.waiting} className="w-full h-11">
              {submitting
                ? "Enviando…"
                : cooldown > 0
                ? `Espera ${cooldown}s`
                : "Enviar enlace de acceso"}
            </Button>
            <p className="text-xs text-muted-foreground text-center pt-2">
              Te enviamos un enlace a tu correo. Sin contraseña.
            </p>
            <p className="text-xs text-muted-foreground text-center">
              <a
                href={planContactMailto("Quiero hablar con el equipo de CloudValley")}
                className="text-foreground underline underline-offset-2 hover:no-underline"
              >
                Hablar con el equipo
              </a>
            </p>
          </form>
        )}
        <PublicLegalLinks className="mt-8" />
      </div>
    </div>
  );
}
