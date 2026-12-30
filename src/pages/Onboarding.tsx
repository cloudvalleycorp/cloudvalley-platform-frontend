import { FormLegalBlock, SessionLegalLinks } from "@/components/legal/LegalParts";
import { useFormLegal } from "@/lib/legal";
import { useEffect, useState } from "react";
import { BrandHeader } from "@/components/brand/BrandHeader";
import { Link, useNavigate } from "react-router-dom";
import { ActionLink, Button, TextField } from "@/components/ds";
import { LoadingState } from "@/components/LoadingState";
import { ACCEPT_INVITE_URL, MEMBERSHIP_INTENT_KEY, REQUEST_MEMBERSHIP_URL, rememberPendingMembership } from "@/lib/membership";
import { GET_SESSION_URL, useAuth } from "@/contexts/AuthContext";
import { AuthShell, AuthTitle, AuthLinks } from "@/components/brand/AuthShell";
import { OwnerOnboarding } from "@/components/onboarding/OwnerOnboarding";
import { FundOwnerOnboarding } from "@/components/onboarding/FundOwnerOnboarding";
import { CaptchaChallenge } from "@/components/CaptchaChallenge";
import { useCaptchaChallenge } from "@/hooks/useCaptchaChallenge";
import { readCaptchaOutcome } from "@/lib/captchaChallenge";
import { TURNSTILE_ACTION_ACCEPT_INVITE } from "@/lib/turnstile";
import { clearInviteParams, useInviteParams } from "@/hooks/useInviteParams";

/**
 * /onboarding hace dos cosas distintas:
 * - con un código de unión (?code=) arma el acceso de quien todavía no entró (CodeInvite);
 * - sin invitación es el onboarding del dueño de su organización: OwnerOnboarding (startup) o FundOwnerOnboarding (fondo).
 * `?role=` e `?invite=` ya no crean nada (spec 6.12): el rol no viaja en la URL y `accept-invite` ignora el token. Muestran el enlace no válido.
 * Los parámetros de la invitación salen de la URL apenas se leen (useInviteParams).
 */
const SEND_FAILED = "No pudimos enviar el enlace. Revisa tu conexión y vuelve a intentarlo.";

export default function Onboarding() {
  const invite = useInviteParams();

  // Unirse con un código: el rol sale del código, en el servidor.
  if (invite.code) return <CodeInvite code={invite.code} />;

  if (invite.invite !== null || invite.role !== null) return <InvalidInviteLink />;

  return <OwnerOnboardingByRole />;
}

function InvalidInviteLink() {
  return (
    <AuthShell>
      <BrandHeader />
      <AuthTitle long title="Este enlace de invitación no es válido o ya venció." subtitle="Pídele a quien te invitó que te comparta uno nuevo." />
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        onClick={() => {
          clearInviteParams();
          window.location.href = "/login";
        }}
      >
        Ir a Ingresar
      </Button>
    </AuthShell>
  );
}

/** El dueño de un fondo pasa por su propio onboarding; el resto (dueño de startup y quien no corresponde) por el de la startup, que ya redirige. */
function OwnerOnboardingByRole() {
  const { role, fund_id, is_owner } = useAuth();
  return (
    <>
      {role === "investor" && fund_id && is_owner ? <FundOwnerOnboarding /> : <OwnerOnboarding />}
      <SessionLegalLinks className="pb-6" />
    </>
  );
}

export { MEMBERSHIP_INTENT_KEY };

function CodeInvite({ code }: { code: string }) {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<"checking" | "authed" | "confirm" | "form" | "done">("checking");
  const [message, setMessage] = useState<string>("");
  const [resultKind, setResultKind] = useState<"success" | "info" | "error">("success");
  const [doneTitle, setDoneTitle] = useState("Listo");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Turnstile solo si el servidor lo exige al canjear el código (interruptor en el servidor); apagado, nada cambia.
  const captcha = useCaptchaChallenge("accept_invite");
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (phase === "done") clearInviteParams();
  }, [phase]);

  const requestMembership = async () => {
    try {
      const r = await fetch(REQUEST_MEMBERSHIP_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ join_code: code }),
      });
      if (r.status === 401) {
        setPhase("form");
        return;
      }
      if (r.status === 201 || r.ok) {
        rememberPendingMembership(code);
        setResultKind("success");
        setDoneTitle("Solicitud enviada");
        setMessage("Un miembro de la organización la va a revisar.");
        setPhase("done");
        return;
      }
      if (r.status === 400 || r.status === 403 || r.status === 429) {
        // 429 is the backend's own throttle on request-membership — not a system
        // failure, so it stays under "info" (no "Reintentar" button) like 400/403,
        // rather than the generic "error" state below.
        const data = await r.json().catch(() => null);
        setResultKind("info");
        setDoneTitle("No se envió la solicitud");
        setMessage(data?.error ?? "No se pudo enviar la solicitud.");
        setPhase("done");
        return;
      }
      setResultKind("error");
      setDoneTitle("No pudimos enviar tu solicitud");
      setMessage("Prueba de nuevo.");
      setPhase("done");
    } catch {
      setResultKind("error");
      setDoneTitle("No pudimos enviar tu solicitud");
      setMessage("Revisa tu conexión y prueba de nuevo.");
      setPhase("done");
    }
  };

  const retry = async () => {
    setRetrying(true);
    await requestMembership();
    setRetrying(false);
  };

  const confirmJoin = async () => {
    setPhase("authed");
    await requestMembership();
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(GET_SESSION_URL, { credentials: "include" });
        if (cancelled) return;
        if (res.ok) {
          // Con sesión abierta no se envía nada solo: la persona confirma que quiere pedir el acceso.
          setPhase("confirm");
          return;
        }
        // 401 or otherwise not authenticated
        setPhase("form");
      } catch {
        if (!cancelled) setPhase("form");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code]);

  // Solo informa (D128): los términos se aceptan al entrar, después de comprobar el correo.
  const legalForm = useFormLegal();
  const canSubmit = /\S+@\S+\.\S+/.test(email);

  const handleSubmit = async () => {
    if (submitting || captcha.waiting) return;
    setSubmitting(true);
    setFormError(null);
    // CodeInvite doesn't know the role the code resolves to (that's decided
    // server-side), so this intent isn't role-tagged — NoMembershipScreen picks
    // it up regardless of which role's screen ends up mounting after login.
    // Without this, the code would only be submitted here if the user was
    // already logged in; for a brand-new user going through the magic-link
    // round trip, it would otherwise be silently lost and no request would
    // ever get sent.
    try {
      localStorage.setItem(
        MEMBERSHIP_INTENT_KEY,
        JSON.stringify({ role: null, email: email.trim().toLowerCase(), savedAt: Date.now(), intent: { kind: "join", code: code.trim().toUpperCase() } })
      );
    } catch {
      // ignore storage errors
    }
    try {
      // full_name is intentionally omitted: whether this email already has an
      // account or not, asking for it here would either be redundant (existing
      // account) or would require the backend to answer differently for new vs.
      // existing emails — which turns this into an oracle for "is this email
      // registered". A brand-new account gets created with no name; the person
      // fills it in later from "Mi cuenta" once logged in.
      const payload: Record<string, unknown> = { email, join_code: code.trim().toUpperCase() };
      if (captcha.token) payload.turnstile_token = captcha.token;
      const res = await fetch(ACCEPT_INVITE_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        if (captcha.absorb(readCaptchaOutcome(res.status, body))) {
          // Verificación pedida o rechazada: no es un envío, no hay "Revisa tu correo".
          setSubmitting(false);
          return;
        }
        if (res.status >= 500 || res.status === 429) {
          setFormError(SEND_FAILED);
          setSubmitting(false);
          return;
        }
      } else if (captcha.siteKey) {
        captcha.renew();
      }
    } catch {
      setFormError(SEND_FAILED);
      setSubmitting(false);
      return;
    }
    setResultKind("success");
    setDoneTitle("Revisa tu correo");
    setMessage(
      "Si los datos son válidos, recibirás un enlace de acceso en tu bandeja en breve."
    );
    setPhase("done");
    setSubmitting(false);
  };

  return (
    <AuthShell>
      <BrandHeader />
      {phase === "checking" || phase === "authed" ? (
        <LoadingState variant="inline" label="Procesando invitación…" className="text-center" />
      ) : phase === "confirm" ? (
        <div className="space-y-4">
          <AuthTitle long title="Pedir acceso a tu equipo" subtitle="Tienes un código de invitación. Al confirmar, enviamos tu solicitud y un miembro de la organización la revisa." />
          <Button variant="primary" size="lg" className="w-full" onClick={() => void confirmJoin()}>
            Enviar solicitud
          </Button>
          <Button variant="ghost" size="lg" className="w-full" onClick={() => navigate("/")}>
            Ahora no
          </Button>
        </div>
      ) : phase === "done" ? (
        <div className="space-y-4">
          <AuthTitle long title={doneTitle} subtitle={message} />
          <Button variant={resultKind === "error" ? "secondary" : "primary"} size="lg" className="w-full" onClick={() => navigate("/")}>
            {doneTitle === "Revisa tu correo" ? "Volver al inicio" : "Ir a la plataforma"}
          </Button>
          {resultKind === "error" && (
            <Button variant="primary" size="lg" className="w-full" onClick={retry} disabled={retrying}>
              {retrying ? "Reintentando…" : "Reintentar"}
            </Button>
          )}
        </div>
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
        >
          <AuthTitle title="Únete a tu equipo" subtitle="Escribe tu correo y te enviamos un enlace para entrar. Al entrar completas tu cuenta y se envía tu solicitud." />
          <div className="space-y-4">
            <TextField id="join-email" label="Tu correo" type="email" autoComplete="email" placeholder="tu@email.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
            <CaptchaChallenge challenge={captcha} action={TURNSTILE_ACTION_ACCEPT_INVITE} disabled={submitting} />
            {formError && (
              <p role="alert" className="text-base text-danger">
                {formError}
              </p>
            )}
            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!canSubmit || submitting || captcha.waiting}>
              {submitting ? "Enviando…" : "Enviar enlace"}
            </Button>
          </div>
          <AuthLinks>
            <ActionLink asChild>
              <Link to="/login">Ya tengo cuenta</Link>
            </ActionLink>
          </AuthLinks>
          <FormLegalBlock form={legalForm} informative />
        </form>
      )}
    </AuthShell>
  );
}
