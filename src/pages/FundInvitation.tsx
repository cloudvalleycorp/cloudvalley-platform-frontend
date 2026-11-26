import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { BrandMark } from "@/components/BrandMark";
import { LoadingState } from "@/components/LoadingState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CaptchaChallenge } from "@/components/CaptchaChallenge";
import { useCaptchaChallenge } from "@/hooks/useCaptchaChallenge";
import { readCaptchaOutcome } from "@/lib/captchaChallenge";
import { TURNSTILE_ACTION_ACCEPT_INVITE } from "@/lib/turnstile";
import { GET_SESSION_URL, useOptionalAuth } from "@/contexts/AuthContext";
import {
  INVITATION_SUPPORT_MESSAGE,
  INVITATION_UNAVAILABLE_MESSAGE,
  PreviewData,
  previewFundInvitation,
  redeemFundInvitation,
} from "@/lib/fundInvitations";

// Página pública /invitacion-fondo (spec 3.5, 8.2 y 8.3).
// Seguridad: el token llega en el fragmento (#token=...), se guarda solo en memoria y se quita de la URL con
// history.replaceState antes de cualquier POST. Nunca va a una URL, a localStorage, a logs ni a la analítica
// (la ruta está excluida en analyticsBeforeSend). Un solo canje por página: guarda síncrona con useRef.

const TITLE = "Te invitaron a unirte a CloudValley";
const NAME_TAKEN = "Ya existe una startup con ese nombre. Prueba con otro.";
const RATE_LIMITED = "Hiciste demasiados intentos. Vuelve a intentarlo en unos minutos.";
const TEMPORARY = "No pudimos completar la operación ahora. Vuelve a intentarlo.";
const VALIDATION = "Revisa los datos ingresados y prueba de nuevo.";
const FALLBACK = "Tu cuenta quedó creada. Entra desde Iniciar sesión con este correo.";
const OTHER_SESSION =
  "Ya hay una sesión abierta con otra cuenta. Si continúas, se cerrará esa sesión y entrarás con la cuenta nueva.";
const SUCCESS_PATH = "/dashboard";
// Texto genérico de todo rechazo (404 `invitation_unavailable`): no dice el motivo. Orienta a quien ya usa CloudValley con otra cuenta.
const OTHER_ACCOUNT_HINT = "Si ya usas CloudValley con otra cuenta, entra a Conexiones y solicita la conexión con el fondo.";

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{16,256}$/;

type Phase = "loading" | "ready" | "unavailable" | "rate" | "temporary" | "fallback" | "redirecting";
type FormError = { kind: "name_taken" | "rate" | "temporary" | "validation" } | null;

/** Lee el token del fragmento y quita el fragmento de la URL. Lo de la query se ignora a propósito. */
function takeTokenFromFragment(): string | null {
  const hash = window.location.hash || "";
  if (!hash) return null;
  const token = new URLSearchParams(hash.replace(/^#/, "")).get("token");
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
  return token && TOKEN_SHAPE.test(token) ? token : null;
}

/** Campos mínimos de la vista previa: sin nombre del fondo o sin correo, el enlace se trata como no disponible. */
function validPreview(data: PreviewData | null): data is PreviewData {
  return (
    !!data &&
    typeof data.fund_name === "string" &&
    data.fund_name.trim() !== "" &&
    typeof data.email === "string" &&
    data.email.trim() !== ""
  );
}

function formatDate(iso: unknown): string | null {
  if (typeof iso !== "string" || !iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("es-AR");
}

/** Fallas de red o del gateway: el canje pudo confirmarse sin que llegara la respuesta. Un 503 de la función no quema la invitación. */
function uncertainOutcome(status: number): boolean {
  return status === 0 || (status >= 500 && status !== 503);
}

export default function FundInvitation() {
  const auth = useOptionalAuth();
  const location = useLocation();
  const navigate = useNavigate();
  // Refs: el efecto de lectura del token corre solo al montar, sin depender de la identidad de location o navigate.
  const locationRef = useRef(location);
  locationRef.current = location;
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const tokenRef = useRef<string | null | undefined>(undefined);
  const submittingRef = useRef(false);
  const doneRef = useRef(false);
  const uncertainRef = useRef(false);

  const [phase, setPhase] = useState<Phase>("loading");
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [startupName, setStartupName] = useState("");
  const [fullName, setFullName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [formError, setFormError] = useState<FormError>(null);
  // Turnstile solo si el servidor lo exige (clave en la vista previa o `captcha_required` al canjear); apagado, el canje no cambia.
  const captcha = useCaptchaChallenge();
  const offerCaptcha = captcha.offer;

  const loadPreview = useCallback(async (isCancelled: () => boolean) => {
    const token = tokenRef.current;
    if (!token) {
      setPhase("unavailable");
      return;
    }
    setPhase("loading");
    const res = await previewFundInvitation(token);
    if (isCancelled()) return;
    if (res.ok && validPreview(res.data)) {
      setPreview(res.data);
      offerCaptcha(res.data.turnstile_site_key);
      setPhase("ready");
    } else if (res.status === 429) {
      setPhase("rate");
    } else if (res.status === 0 || res.status >= 500) {
      setPhase("temporary");
    } else {
      // 404 uniforme y también 400, 401, 403 (Origin) o 415: nunca "sesión venció" ni "sin permiso".
      setPhase("unavailable");
    }
  }, [offerCaptcha]);

  useEffect(() => {
    // Una sola lectura del fragmento aunque el efecto corra dos veces (StrictMode).
    if (tokenRef.current === undefined) tokenRef.current = takeTokenFromFragment();
    // replaceState por fuera del router no actualiza su `location`: se reemplaza también ahí, sin el hash, antes del
    // primer POST, para que ningún componente lea el token desde useLocation(). No re-ejecuta este efecto.
    const { pathname, search, hash, state } = locationRef.current;
    if (hash) navigateRef.current({ pathname, search }, { replace: true, state });
    let cancelled = false;
    void loadPreview(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadPreview]);

  const sessionEmail = auth?.user ? (auth.email ?? auth.user.email ?? "") : null;
  const otherSession =
    !!preview && sessionEmail !== null && sessionEmail.trim().toLowerCase() !== preview.email.trim().toLowerCase();
  const authLoading = !!auth?.loading;

  const confirmSession = async (email: string): Promise<boolean> => {
    try {
      const res = await fetch(GET_SESSION_URL, { credentials: "include" });
      if (res.status !== 200) return false;
      const data = (await res.json().catch(() => null)) as { email?: unknown } | null;
      return typeof data?.email === "string" && data.email.trim().toLowerCase() === email.trim().toLowerCase();
    } catch {
      return false;
    }
  };

  const redeem = async () => {
    const token = tokenRef.current;
    if (!token || !preview || submittingRef.current || doneRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setFormError(null);
    setConfirming(false);
    const res = await redeemFundInvitation({ token, startupName: startupName.trim(), fullName: fullName.trim(), turnstileToken: captcha.token });
    if (!res.ok && captcha.absorb(readCaptchaOutcome(res.status, { code: res.code, turnstile_site_key: res.turnstileSiteKey }))) {
      // Verificación pedida o rechazada: la invitación no se consumió. Se pide un widget nuevo y se puede reintentar.
      submittingRef.current = false;
      setSubmitting(false);
      return;
    }
    if (res.ok) {
      // Nunca un segundo canje desde esta página, pase lo que pase con la sesión.
      doneRef.current = true;
      if (await confirmSession(preview.email)) {
        setPhase("redirecting");
        window.location.assign(SUCCESS_PATH);
      } else {
        setPhase("fallback");
      }
      return;
    }
    submittingRef.current = false;
    setSubmitting(false);
    if (res.status === 409 && res.code === "startup_name_taken") {
      setFormError({ kind: "name_taken" });
    } else if (res.status === 400) {
      setFormError({ kind: "validation" });
    } else if (res.status === 429) {
      setFormError({ kind: "rate" });
    } else if (res.status === 0 || res.status >= 500 || res.status === 409) {
      if (uncertainOutcome(res.status)) uncertainRef.current = true;
      setFormError({ kind: "temporary" });
    } else if (uncertainRef.current && res.status === 404) {
      // Un intento anterior pudo crear la cuenta sin que llegara la respuesta y el reintento recibe el 404 uniforme
      // (spec 4.5). Un 401, 403 (Origin) o 415 se rechaza antes de mirar la invitación y no prueba nada: error único.
      doneRef.current = true;
      setPhase("fallback");
    } else {
      doneRef.current = true;
      setPhase("unavailable");
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || doneRef.current) return;
    if (!startupName.trim() || !fullName.trim()) {
      setFormError({ kind: "validation" });
      return;
    }
    if (captcha.waiting) return;
    if (otherSession && !confirming) {
      setConfirming(true);
      return;
    }
    void redeem();
  };

  const retryPreview = () => void loadPreview(() => false);

  let body: JSX.Element;
  if (phase === "loading" || phase === "redirecting") {
    body = <LoadingState variant="inline" label="Cargando invitación…" className="text-center animate-fade-in" />;
  } else if (phase === "unavailable") {
    body = (
      <div className="animate-fade-in text-center space-y-3" role="alert">
        <p className="text-base">{INVITATION_UNAVAILABLE_MESSAGE}</p>
        <p className="text-sm">{OTHER_ACCOUNT_HINT}</p>
        <p className="text-sm text-muted-foreground">{INVITATION_SUPPORT_MESSAGE}</p>
        <Button asChild variant="outline" className="min-h-11">
          <Link to="/conexiones">Ir a Conexiones</Link>
        </Button>
      </div>
    );
  } else if (phase === "rate" || phase === "temporary") {
    body = (
      <div className="animate-fade-in text-center space-y-4" role="alert">
        <p className="text-base">{phase === "rate" ? RATE_LIMITED : TEMPORARY}</p>
        <Button variant="outline" onClick={retryPreview}>
          Reintentar
        </Button>
      </div>
    );
  } else if (phase === "fallback") {
    body = (
      <div className="animate-fade-in text-center space-y-4" role="status">
        <p className="text-base">{FALLBACK}</p>
        <Button asChild>
          <Link to="/login">Iniciar sesión</Link>
        </Button>
      </div>
    );
  } else {
    const p = preview as PreviewData;
    const expires = formatDate(p.expires_at);
    const nameErrorId = "fund-invitation-startup-error";
    const formMessage =
      formError?.kind === "rate" ? RATE_LIMITED : formError?.kind === "temporary" ? TEMPORARY : formError?.kind === "validation" ? VALIDATION : null;
    body = (
      <div className="animate-fade-in space-y-6">
        <h1 className="text-3xl font-medium tracking-tight">{TITLE}</h1>
        <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Fondo</dt>
          <dd>{p.fund_name}</dd>
          {p.inviter_name ? (
            <>
              <dt className="text-muted-foreground">Te invita</dt>
              <dd>{p.inviter_name}</dd>
            </>
          ) : null}
          <dt className="text-muted-foreground">Tu correo</dt>
          <dd>{p.email}</dd>
          {expires ? (
            <>
              <dt className="text-muted-foreground">La invitación vence el</dt>
              <dd>{expires}</dd>
            </>
          ) : null}
        </dl>

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="fund-invitation-startup">Nombre de tu startup</Label>
            <Input
              id="fund-invitation-startup"
              value={startupName}
              onChange={(e) => {
                setStartupName(e.target.value);
                if (formError?.kind === "name_taken") setFormError(null);
              }}
              aria-invalid={formError?.kind === "name_taken" ? true : undefined}
              aria-describedby={formError?.kind === "name_taken" ? nameErrorId : undefined}
              autoComplete="organization"
              disabled={submitting}
            />
            {formError?.kind === "name_taken" ? (
              <p id={nameErrorId} className="text-sm text-destructive">
                {NAME_TAKEN}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fund-invitation-name">Tu nombre</Label>
            <Input
              id="fund-invitation-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              autoComplete="name"
              disabled={submitting}
            />
          </div>

          <p className="text-sm text-muted-foreground">
            {`Al continuar se crea tu cuenta con este correo. ${p.fund_name} podrá ver lo que decidas compartir.`}
          </p>

          <CaptchaChallenge challenge={captcha} action={TURNSTILE_ACTION_ACCEPT_INVITE} disabled={submitting} />

          {formMessage ? (
            <p className="text-sm text-destructive" role="alert">
              {formMessage}
            </p>
          ) : null}

          {confirming ? (
            <div className="space-y-3 rounded-md border p-4" role="alert">
              <p className="text-sm">{OTHER_SESSION}</p>
              <div className="flex gap-2">
                <Button type="button" onClick={() => void redeem()} disabled={submitting}>
                  Continuar
                </Button>
                <Button type="button" variant="outline" onClick={() => setConfirming(false)} disabled={submitting}>
                  Cancelar
                </Button>
              </div>
            </div>
          ) : (
            <Button type="submit" disabled={submitting || authLoading || captcha.waiting} className="w-full">
              Crear mi startup y conectarla
            </Button>
          )}
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-6 py-12">
      <BrandMark />
      <div className="w-full max-w-xl">{body}</div>
    </div>
  );
}
