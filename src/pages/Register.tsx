import { FormLegalBlock } from "@/components/legal/LegalParts";
import { MISSING_REQUIRED_CODE, useFormLegal } from "@/lib/legal";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { BrandMark } from "@/components/BrandMark";
import { FormField } from "@/components/FormField";
import { LoadingState } from "@/components/LoadingState";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EMAIL_FORMAT_MESSAGE, isValidEmailFormat } from "@/lib/email";
import { planContactMailto } from "@/lib/plans";
import { isLinkTokenShape, previewRegisterLink, registerPerson, validRegisterPreview, type RegisterPreview } from "@/lib/registerLink";

// Página pública /r (spec mvp-planes-seats-y-cobros 6.1 y 6.2). Una sola ruta para todos los enlaces de registro.
// Seguridad: el token llega en el fragmento (#k=...), se guarda solo en memoria y se quita de la URL con history.replaceState (y del router)
// antes de cualquier POST: no queda en el historial. Nunca va a una query, a localStorage, a logs ni a la analítica (la ruta está excluida
// en analyticsBeforeSend). El rol y el tipo NO se leen de la URL: salen de la vista previa que arma el servidor.
// Contrato: auth/register-person. Las respuestas son uniformes a propósito: con o sin cuenta, con o sin correo enviado, el mensaje es el mismo.

export const REGISTER_UNAVAILABLE = "Este enlace no está disponible. Puede haber vencido o el registro estar cerrado por ahora.";
export const REGISTER_UNAVAILABLE_HELP =
  "Si recargaste la página, abre otra vez el enlace que recibiste. Si necesitas ayuda, escribe a team@cloudvalley.vc.";
export const REGISTER_SENT = "Si el correo y el enlace son válidos, recibirás un correo en breve. El enlace dura 15 minutos y puedes pedir otro.";
const CAPTCHA_FAILED = "No pudimos verificar que eres una persona. Vuelve a intentarlo.";
const VERIFICATION_UNAVAILABLE = "No pudimos completar la verificación ahora. Vuelve a intentarlo en unos minutos o escribe a team@cloudvalley.vc.";
const WIDGET_FAILED = "No pudimos cargar la verificación. Revisa tu conexión o desactiva los bloqueadores y vuelve a intentarlo.";
const TEMPORARY = "No pudimos completar la operación ahora. Vuelve a intentarlo.";
const NETWORK = "No pudimos conectar con el servidor. Revisa tu conexión y prueba de nuevo.";
const NAME_NEEDED = "Escribe un nombre válido para tu startup.";
export const RESEND_COOLDOWN_SECONDS = 60;

type Phase = "loading" | "ready" | "unavailable" | "temporary" | "sent";

/** Lee el token del fragmento (#k=) y quita el fragmento de la URL. Lo que venga en la query se ignora a propósito. */
function takeTokenFromFragment(): string | null {
  const hash = window.location.hash || "";
  if (!hash) return null;
  const token = new URLSearchParams(hash.replace(/^#/, "")).get("k");
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
  return isLinkTokenShape(token) ? token : null;
}

export default function Register() {
  const location = useLocation();
  const navigate = useNavigate();
  // Refs: el efecto de lectura del token corre solo al montar, sin depender de la identidad de location o navigate.
  const locationRef = useRef(location);
  locationRef.current = location;
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const tokenRef = useRef<string | null | undefined>(undefined);
  const submittingRef = useRef(false);

  const [phase, setPhase] = useState<Phase>("loading");
  const [preview, setPreview] = useState<RegisterPreview | null>(null);
  const [email, setEmail] = useState("");
  const [startupName, setStartupName] = useState("");
  const [askName, setAskName] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [widgetFailed, setWidgetFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  // El enlace de un fondo deja a la persona como dueña: el servidor lo anuncia en `legal_required`.
  const legalForm = useFormLegal({ enabled: phase === "ready", dpa: !!preview?.legal_required?.includes("dpa") });

  const loadPreview = useCallback(async (isCancelled: () => boolean) => {
    const token = tokenRef.current;
    if (!token) {
      setPhase("unavailable");
      return;
    }
    setPhase("loading");
    const res = await previewRegisterLink(token);
    if (isCancelled()) return;
    if (res.ok && validRegisterPreview(res.data)) {
      setPreview(res.data);
      setPhase("ready");
    } else if (res.status === 0 || res.status >= 500) {
      setPhase("temporary");
    } else {
      // 404 uniforme (inexistente, vencido, revocado, agotado, registro cerrado, sin verificación) y también 400 o 403: nunca se distingue el motivo.
      setPhase("unavailable");
    }
  }, []);

  useEffect(() => {
    // Una sola lectura del fragmento aunque el efecto corra dos veces (StrictMode).
    if (tokenRef.current === undefined) tokenRef.current = takeTokenFromFragment();
    // replaceState por fuera del router no actualiza su `location`: se reemplaza también ahí, sin el hash, antes del primer POST,
    // para que ningún componente lea el token desde useLocation(). No re-ejecuta este efecto.
    const { pathname, hash, state } = locationRef.current;
    if (hash || locationRef.current.search) navigateRef.current({ pathname }, { replace: true, state });
    let cancelled = false;
    void loadPreview(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadPreview]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  /** El token de Turnstile es de un solo uso: tras cualquier envío que llegó a verificarse se pide uno nuevo. */
  const resetWidget = () => {
    setCaptcha(null);
    setWidgetFailed(false);
    setWidgetKey((k) => k + 1);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || cooldown > 0) return;
    const token = tokenRef.current;
    if (!token || !preview) return;
    setFormError(null);
    if (!isValidEmailFormat(email)) {
      setEmailError(EMAIL_FORMAT_MESSAGE);
      return;
    }
    if (legalForm.missing) return;
    if (!captcha) {
      setFormError("Completa la verificación para continuar.");
      return;
    }
    if (askName && !startupName.trim()) {
      setNameError(NAME_NEEDED);
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setEmailError(null);
    setNameError(null);
    const res = await registerPerson({ linkToken: token, email, turnstileToken: captcha, startupName: askName ? startupName : undefined, legal: legalForm.payload() });
    submittingRef.current = false;
    setSubmitting(false);
    if (res.ok) {
      resetWidget();
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setPhase("sent");
      return;
    }
    if (res.code === MISSING_REQUIRED_CODE) {
      // El servidor lo rechaza antes de verificar Turnstile y no envía nada: se piden las casillas.
      legalForm.reject();
      return;
    }
    if (res.code === "invalid_email") {
      // Se rechaza antes de verificar Turnstile: el token sigue valiendo.
      setEmailError(EMAIL_FORMAT_MESSAGE);
      return;
    }
    if (res.code === "invalid_name") {
      // Algunos enlaces crean la startup con el nombre que escribas: el servidor lo pide y recién ahí se muestra el campo.
      setAskName(true);
      setNameError(NAME_NEEDED);
      return;
    }
    resetWidget();
    if (res.code === "captcha_failed") setFormError(CAPTCHA_FAILED);
    else if (res.code === "verification_unavailable") setFormError(VERIFICATION_UNAVAILABLE);
    else if (res.status === 0) setFormError(NETWORK);
    else if (res.code === "temporarily_unavailable" || res.status >= 500) setFormError(TEMPORARY);
    else setPhase("unavailable");
  };

  const askAnother = () => {
    if (cooldown > 0) return;
    setFormError(null);
    setPhase("ready");
  };

  const retryPreview = () => void loadPreview(() => false);

  let body: JSX.Element;
  if (phase === "loading") {
    body = <LoadingState variant="inline" label="Cargando…" className="text-center animate-fade-in" />;
  } else if (phase === "unavailable") {
    body = (
      <div className="animate-fade-in text-center space-y-3" role="alert">
        <h1 className="text-2xl font-medium tracking-tight">{REGISTER_UNAVAILABLE}</h1>
        <p className="text-sm text-muted-foreground">{REGISTER_UNAVAILABLE_HELP}</p>
        <Button asChild variant="outline" className="min-h-11">
          <Link to="/login">Ir a Ingresar</Link>
        </Button>
      </div>
    );
  } else if (phase === "temporary") {
    body = (
      <div className="animate-fade-in text-center space-y-4" role="alert">
        <p className="text-base">{TEMPORARY}</p>
        <Button variant="outline" className="min-h-11" onClick={retryPreview}>
          Reintentar
        </Button>
      </div>
    );
  } else if (phase === "sent") {
    body = (
      <div className="animate-fade-in text-center space-y-4" role="status">
        <h1 className="text-2xl font-medium tracking-tight">Revisa tu correo</h1>
        <p className="text-base">{REGISTER_SENT}</p>
        <p className="text-sm text-muted-foreground">Si no lo ves, revisa la carpeta de correo no deseado.</p>
        <Button type="button" variant="outline" className="min-h-11 w-full" disabled={cooldown > 0} onClick={askAnother}>
          {cooldown > 0 ? `Pedir otro correo en ${cooldown} s` : "Pedir otro correo"}
        </Button>
      </div>
    );
  } else {
    const p = preview as RegisterPreview;
    const isFund = p.ui === "fund";
    body = (
      <div className="animate-fade-in space-y-6">
        <div className="space-y-2">
          <h1 className="text-3xl font-medium tracking-tight">{isFund ? "Crea tu cuenta para tu fondo" : "Crea tu cuenta"}</h1>
          <p className="text-sm text-muted-foreground">
            {isFund
              ? "Escribe tu correo y te enviamos un enlace de acceso. Después podrás crear tu fondo."
              : "Escribe tu correo y te enviamos un enlace de acceso. Después podrás unirte a una startup o crear la tuya."}
          </p>
        </div>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <FormField label="Tu correo" htmlFor="register-email" error={emailError ?? undefined}>
            <Input
              id="register-email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError(null);
              }}
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? "register-email-error" : undefined}
              autoComplete="email"
              autoFocus
              required
              disabled={submitting}
              className="h-11"
              placeholder="tu@email.com"
            />
          </FormField>
          {askName ? (
            <FormField label="Nombre de tu startup" htmlFor="register-startup" error={nameError ?? undefined}>
              <Input
                id="register-startup"
                value={startupName}
                onChange={(e) => {
                  setStartupName(e.target.value);
                  setNameError(null);
                }}
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? "register-startup-error" : undefined}
                autoComplete="organization"
                disabled={submitting}
                className="h-11"
              />
            </FormField>
          ) : null}
          <div className="space-y-2">
            <TurnstileWidget
              key={widgetKey}
              siteKey={p.turnstile_site_key}
              onToken={(t) => {
                setCaptcha(t);
                setWidgetFailed(false);
                setFormError(null);
              }}
              onExpire={() => setCaptcha(null)}
              onError={() => {
                setCaptcha(null);
                setWidgetFailed(true);
              }}
            />
            {widgetFailed ? (
              <div className="space-y-2" role="alert">
                <p className="text-xs text-destructive-dark">{WIDGET_FAILED}</p>
                <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={resetWidget}>
                  Reintentar verificación
                </Button>
              </div>
            ) : null}
          </div>
          {formError ? (
            <p className="text-sm text-destructive-dark" role="alert">
              {formError}
            </p>
          ) : null}
          <FormLegalBlock form={legalForm} orgName={askName ? startupName : undefined} />
          <Button type="submit" className="w-full min-h-11" disabled={submitting || !captcha || legalForm.missing}>
            {submitting ? "Enviando…" : "Enviar enlace de acceso"}
          </Button>
          <p className="text-xs text-muted-foreground text-center">
            Si necesitas ayuda, escribe a{" "}
            <a href={planContactMailto("Ayuda con mi registro en CloudValley")} className="text-foreground underline underline-offset-2 hover:no-underline">
              team@cloudvalley.vc
            </a>
            .
          </p>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-6 py-12">
      <BrandMark />
      <div className="w-full max-w-sm">{body}</div>
    </div>
  );
}
