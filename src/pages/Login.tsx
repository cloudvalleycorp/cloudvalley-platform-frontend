import { PublicLegalLinks } from "@/components/legal/LegalParts";
import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { REQUEST_MAGIC_LINK_URL, useAuth } from "@/contexts/AuthContext";
import { ActionLink, Button, Card, TextField } from "@/components/ds";
import { memoryText } from "@/lib/memoryText";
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
// En el reingreso el reenvío espera 5 s más que la ventana de 60 s del servidor, para no caer justo en ella.
const REAUTH_COOLDOWN_SECONDS = 65;
// Marca de que esta misma persona pidió un enlace de reingreso: en localStorage (el enlace del correo se abre en otra pestaña) y vigente 30 minutos.
const REAUTH_SENT_KEY = "cv_reauth_sent_at";
const REAUTH_MARK_TTL_MS = 30 * 60 * 1000;

/** ¿Hay una marca vigente? Un valor no numérico, futuro o caducado (o un storage que falla) no cuenta. */
function hasFreshReauthMark(): boolean {
  try {
    const raw = localStorage.getItem(REAUTH_SENT_KEY);
    if (!raw || !/^\d{1,15}$/.test(raw)) return false;
    const age = Date.now() - Number(raw);
    return age >= 0 && age <= REAUTH_MARK_TTL_MS;
  } catch {
    return false;
  }
}
function setReauthMark(on: boolean) {
  try {
    if (on) localStorage.setItem(REAUTH_SENT_KEY, String(Date.now()));
    else localStorage.removeItem(REAUTH_SENT_KEY);
  } catch {
    /* sin storage: no hay marca */
  }
}
const REAUTH_FALLBACK_NEXT = "/settings/memoria";

/** Destino del reingreso: una ruta interna válida sin consulta ni fragmento, o Memoria. Nunca la raíz. */
function reauthNext(raw: string | null): string {
  const safe = safeInternalPath(raw);
  return safe && !/[?#]/.test(safe) ? safe : REAUTH_FALLBACK_NEXT;
}

const SEND_ERROR_MESSAGE = "No pudimos enviar el enlace. Revisa tu conexión y prueba de nuevo.";
const RATE_LIMITED_MESSAGE = "Recibimos muchas solicitudes de acceso desde esta conexión. Espera un rato, hasta una hora, y vuelve a intentarlo.";

export default function Login() {
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  const nextParam = params.get("next");
  const invalidLink = params.get("error") === "invalid_link";
  // Reingreso por sesión vieja: con sesión y el valor exacto "1", o con sesión, `error=invalid_link` y una marca vigente de que esta
  // misma persona pidió un enlace de reingreso. Sin marca, `invalid_link` con sesión redirige como siempre.
  // La marca se consume al leerla (estado inicial + borrado en un efecto): solo cubre el "segundo clic" inmediato.
  const [freshMark] = useState(hasFreshReauthMark);
  useEffect(() => {
    setReauthMark(false);
  }, []);
  const reauthByLink = !!user && invalidLink && freshMark;
  const reauth = !!user && (params.get("reauth") === "1" || reauthByLink);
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
  const [sendError, setSendError] = useState(false);
  // Turnstile solo si el servidor lo exige (interruptor en el servidor): sin `siteKey` el login funciona igual que siempre.
  const captcha = useCaptchaChallenge("login");

  // El destino viaja en ?next=; se recuerda hasta que el enlace mágico vuelva a la app (Index lo consume).
  // En el reingreso no: el destino ya viaja en el token y no debe mandar a la persona a otra página al pasar por "/".
  useEffect(() => {
    if (!reauth) rememberNext(nextParam);
  }, [nextParam, reauth]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  if (loading) return <LoadingState variant="fullScreen" />;
  // Con sesión, la raíz decide por rol (y descarta un destino de otro rol).
  if (user && !reauth) {
    const dest = safeInternalPath(nextParam) ?? consumeNext();
    return <Navigate to={dest ? `/?next=${encodeURIComponent(dest)}` : "/"} replace />;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void doSend();
  };

  const doSend = async () => {
    if (cooldown > 0 || submitting) return;
    if (!reauth && !isValidEmailFormat(email)) {
      setEmailError(EMAIL_FORMAT_MESSAGE);
      return;
    }
    // Un fallo al reenviar vuelve al formulario, que es donde se muestran los errores y el desafío.
    const backToForm = () => {
      setSent(false);
      setSubmitting(false);
    };
    setSubmitting(true);
    setRateLimited(false);
    setSendError(false);
    try {
      // En el reingreso el correo sale SIEMPRE de la sesión, nunca del input ni del DOM.
      const payload: Record<string, string> = { email: reauth ? user!.email.trim() : email.trim() };
      if (captcha.token) payload.turnstile_token = captcha.token;
      // El destino viaja en el token para volver a él tras el enlace de acceso.
      const next = reauth ? reauthNext(nextParam) : safeInternalPath(nextParam);
      if (next) payload.next = next;
      const res = await fetch(REQUEST_MAGIC_LINK_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        if (res.status === 429 && (body?.code === "rate_limited" || reauth)) {
          // No se envió ningún correo: no se muestra el aviso de envío.
          if (captcha.siteKey) captcha.renew();
          setRateLimited(true);
          backToForm();
          return;
        }
        if (captcha.absorb(readCaptchaOutcome(res.status, body))) {
          // El servidor pidió (o rechazó) la verificación: no es un envío, no hay aviso de "enlace enviado" ni espera.
          backToForm();
          return;
        }
        if (reauth || res.status >= 500) {
          // Reingreso, o fallo del servidor (5xx): no es un envío. No hay aviso de "enlace enviado" ni espera.
          // El mensaje uniforme solo vale para 2xx y 4xx de negocio.
          if (captcha.siteKey) captcha.renew();
          setSendError(true);
          backToForm();
          return;
        }
      } else if (captcha.siteKey) {
        captcha.renew(); // el token ya se usó: el siguiente envío pide uno nuevo
      }
    } catch {
      // Un fallo de red no es un envío: nunca se promete un enlace que no se pidió (AUD-025).
      if (captcha.siteKey) captcha.renew();
      setSendError(true);
      backToForm();
      return;
    }
    setReauthMark(reauth);
    setSubmitting(false);
    setSent(true);
    setCooldown(reauth ? REAUTH_COOLDOWN_SECONDS : COOLDOWN_SECONDS);
  };

  return (
    <AuthShell>
      <BrandHeader asHeading tagline="Acceso con enlace mágico" />

        {accountDeleted && (
          <Card role="status" className="mb-4">
            {accountDeleted.date ? `Tu cuenta se eliminará el ${accountDeleted.date}. Si cambias de idea, entra con tu correo antes.` : "Tu cuenta se eliminará en 30 días. Si cambias de idea, entra con tu correo antes."}
          </Card>
        )}

        {invalidLink && !reauthByLink && (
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

        {reauth && (
          <div className="mb-4 space-y-2 text-center">
            {!reauthByLink && <p className="text-base text-text">{memoryText.reauth_login_intro}</p>}
            {reauthByLink && !sent && (
              <p role="alert" className="text-base text-text">
                {memoryText.reauth_login_link_used}
              </p>
            )}
            <ActionLink asChild>
              <Link to={reauthNext(nextParam)}>{memoryText.reauth_login_back}</Link>
            </ActionLink>
          </div>
        )}

        {sent ? (
          <div className="space-y-4">
            <p className="text-base text-text text-center">
              {reauth
                ? memoryText.reauth_login_sent(user!.email)
                : "Si tu correo está habilitado, vas a recibir un enlace de acceso en tu casilla en los próximos minutos."}
            </p>
            {reauth ? (
              <p className="text-xs text-text-secondary text-center">
                Si no llega en unos minutos, revisa el correo no deseado o{" "}
                <a href="mailto:team@cloudvalley.vc?subject=Confirmar%20que%20soy%20yo" className="hit-target text-text underline underline-offset-2 hover:no-underline focus-visible:rounded-btn focus-visible:outline-none focus-visible:shadow-focus">
                  escríbenos
                </a>
                .
              </p>
            ) : (
              <p className="text-xs text-text-secondary text-center">
                Si aún no tienes cuenta o no recibes el enlace,{" "}
                <a href="mailto:team@cloudvalley.vc?subject=Acceso%20a%20CloudValley" className="hit-target text-text underline underline-offset-2 hover:no-underline focus-visible:rounded-btn focus-visible:outline-none focus-visible:shadow-focus">
                  escríbenos
                </a>
                .
              </p>
            )}
            <Button
              type="button"
              onClick={() => {
                // En el reingreso se reenvía directo (un clic); en el login normal se vuelve al formulario.
                if (reauth) void doSend();
                else setSent(false);
              }}
              disabled={cooldown > 0 || submitting}
              size="lg"
              className="w-full"
            >
              {submitting ? "Enviando…" : cooldown > 0 ? `Reenviar en ${cooldown}s` : "Enviar otro enlace"}
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <TextField
              label="Correo"
              type="email"
              placeholder="tu@email.com"
              value={reauth ? user!.email : email}
              readOnly={reauth}
              aria-readonly={reauth || undefined}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError(null);
              }}
              error={emailError ? <span role="alert">{emailError}</span> : undefined}
              required
              autoFocus={!reauth}
              hint={reauth ? memoryText.reauth_login_email_hint : undefined}
            />
            {rateLimited && (
              <p role="alert" className="text-xs text-danger">
                {reauth ? memoryText.reauth_login_rate_limited : RATE_LIMITED_MESSAGE}
              </p>
            )}
            {sendError && (
              <p role="alert" className="text-xs text-danger">
                {reauth ? memoryText.reauth_login_error : SEND_ERROR_MESSAGE}
              </p>
            )}
            <CaptchaChallenge challenge={captcha} action={TURNSTILE_ACTION_LOGIN} disabled={submitting} />
            <Button type="submit" variant="primary" size="lg" disabled={submitting || cooldown > 0 || captcha.waiting} className="w-full">
              {submitting
                ? "Enviando…"
                : cooldown > 0
                ? `Espera ${cooldown}s`
                : reauth
                ? memoryText.reauth_login_submit
                : "Enviar enlace de acceso"}
            </Button>
            {!reauth && (
              <p className="text-xs text-text-secondary text-center pt-2">
                Te enviamos un enlace a tu correo. Sin contraseña.
              </p>
            )}
          </form>
        )}
        <PublicLegalLinks contact className="mt-8" />
    </AuthShell>
  );
}
