import { FormLegalBlock, SessionLegalLinks } from "@/components/legal/LegalParts";
import { MISSING_REQUIRED_CODE, useFormLegal } from "@/lib/legal";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ACCEPT_INVITE_URL, REQUEST_MEMBERSHIP_URL, rememberPendingMembership } from "@/lib/membership";
import { GET_SESSION_URL, useAuth } from "@/contexts/AuthContext";
import { BrandMark } from "@/components/BrandMark";
import { EmptyState } from "@/components/EmptyState";
import { Link2Off } from "lucide-react";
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
export default function Onboarding() {
  const invite = useInviteParams();

  // Unirse con un código: el rol sale del código, en el servidor.
  if (invite.code) return <CodeInvite code={invite.code} />;

  if (invite.invite !== null || invite.role !== null) return <InvalidInviteLink />;

  return <OwnerOnboardingByRole />;
}

function InvalidInviteLink() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-6">
      <BrandMark />
      <div className="max-w-sm">
        <EmptyState
          icon={Link2Off}
          title="Este enlace de invitación no es válido o ya venció."
          description="Pídele a quien te invitó que te comparta uno nuevo."
          action={{
            label: "Ir al inicio",
            onClick: () => {
              clearInviteParams();
              window.location.href = "/login";
            },
          }}
        />
      </div>
    </div>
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

export const MEMBERSHIP_INTENT_KEY = "cv:membership_intent";

function CodeInvite({ code }: { code: string }) {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<"checking" | "authed" | "form" | "done">("checking");
  const [message, setMessage] = useState<string>("");
  const [resultKind, setResultKind] = useState<"success" | "info" | "error">("success");
  const [doneTitle, setDoneTitle] = useState("Listo");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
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
        setDoneTitle("Listo");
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

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(GET_SESSION_URL, { credentials: "include" });
        if (cancelled) return;
        if (res.ok) {
          setPhase("authed");
          await requestMembership();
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

  const legalForm = useFormLegal();
  const legalMissing = legalForm.missing;
  const canSubmit = /\S+@\S+\.\S+/.test(email) && !legalMissing;

  const handleSubmit = async () => {
    if (submitting || captcha.waiting || legalMissing) return;
    setSubmitting(true);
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
        JSON.stringify({ role: null, intent: { kind: "join", code: code.trim().toUpperCase() } })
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
      const legalPayload = legalForm.payload();
      if (legalPayload) payload.legal = legalPayload;
      const res = await fetch(ACCEPT_INVITE_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        if (res.status === 400 && body?.code === MISSING_REQUIRED_CODE) {
          // No se creó la cuenta ni se envió nada.
          if (captcha.siteKey) captcha.renew();
          legalForm.reject();
          setSubmitting(false);
          return;
        }
        if (captcha.absorb(readCaptchaOutcome(res.status, body))) {
          // Verificación pedida o rechazada: no es un envío, no hay "Revisa tu correo".
          setSubmitting(false);
          return;
        }
      } else if (captcha.siteKey) {
        captcha.renew();
      }
    } catch {
      // do not leak backend errors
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
    <div className="min-h-screen bg-background flex items-center justify-center px-6 py-12">
      <BrandMark />
      <div className="w-full max-w-xl">
        {phase === "checking" || phase === "authed" ? (
          <div className="text-center text-sm text-muted-foreground animate-fade-in">
            Procesando invitación…
          </div>
        ) : phase === "done" ? (
          <div className="animate-fade-in text-center space-y-5">
            <h1 className="text-3xl font-medium tracking-tight">{doneTitle}</h1>
            <p className="text-sm text-muted-foreground">{message}</p>
            <div className="flex items-center justify-center gap-2 pt-1">
              {resultKind === "error" && (
                <Button variant="outline" onClick={retry} disabled={retrying}>
                  {retrying ? "Reintentando…" : "Reintentar"}
                </Button>
              )}
              <Button onClick={() => navigate("/")}>
                {doneTitle === "Revisa tu correo" ? "Volver al inicio" : "Ir a la plataforma"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="animate-fade-in space-y-6">
            <div>
              <h1 className="text-2xl font-medium tracking-tight">
                Te estás uniendo a una organización existente
              </h1>
              <p className="text-sm text-muted-foreground mt-2">
                Ingresa tu correo para recibir un enlace de acceso. Si ya tienes cuenta, no
                hace falta nada más; si no, podrás completar tu nombre después desde
                "Mi cuenta".
              </p>
            </div>
            <div className="space-y-3">
              <Input
                type="email"
                placeholder="tu@email.com"
                aria-label="Tu correo"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-11"
                autoFocus
              />
            </div>
            <FormLegalBlock form={legalForm} />
            <CaptchaChallenge challenge={captcha} action={TURNSTILE_ACTION_ACCEPT_INVITE} disabled={submitting} />
            <div className="flex justify-end">
              <Button onClick={handleSubmit} disabled={!canSubmit || submitting || captcha.waiting}>
                {submitting ? "Enviando…" : "Recibir enlace"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
