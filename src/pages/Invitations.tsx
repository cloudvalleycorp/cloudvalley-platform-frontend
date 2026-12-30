import { PublicLegalLinks } from "@/components/legal/LegalParts";
import { redirectToLogin } from "@/lib/navigation";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle } from "lucide-react";
import { ActionLink, Button, Card } from "@/components/ds";
import { AuthShell, AuthTitle } from "@/components/brand/AuthShell";
import { BrandHeader } from "@/components/brand/BrandHeader";
import { LoadingState } from "@/components/LoadingState";
import { useAuth } from "@/contexts/AuthContext";
import { DECIDE_INVITATION_URL, MEMBER_PERMISSIONS_NOTICE, entityWords } from "@/lib/membership";

type InvitationInfo = {
  invitation_id: string;
  target_type: "company" | "fund";
  target_name: string;
  invited_by_name: string;
  status: "pending" | "accepted" | "declined" | "expired";
  expires_at: string;
};

// Texto propio para cada rechazo al decidir: nunca se muestra el error crudo del servidor (AUD-026).
const DECIDE_ERROR_FALLBACK = "No pudimos procesar tu decisión. Vuelve al inicio y revisa tu invitación.";
const DECIDE_ERROR_TEMPORARY = "No pudimos procesar tu decisión por un problema temporal. Prueba de nuevo en unos minutos.";

type DecideLink = "settings" | "home" | null;

function decideErrorText(status: number, serverMessage: unknown, noun: string): { text: string; link: DecideLink } {
  if (status >= 500) return { text: DECIDE_ERROR_TEMPORARY, link: null };
  if (status === 429) return { text: "Hiciste varios intentos seguidos. Espera un momento y prueba de nuevo.", link: null };
  if (status === 404) return { text: "Esta invitación ya no está disponible. Pídele una nueva a quien te invitó.", link: "home" };
  const m = typeof serverMessage === "string" ? serverMessage.toLowerCase() : "";
  if (m.includes("ya perteneces")) {
    const other = noun === "fondo" ? "otro fondo" : "otra startup";
    return { text: `Tu cuenta ya pertenece a ${other}. Para aceptar esta invitación, primero deja tu ${noun} actual desde Configuración.`, link: "settings" };
  }
  if (m.includes("venció") || m.includes("vencio")) {
    return { text: "Esta invitación venció. Pídele una nueva a quien te invitó.", link: "home" };
  }
  if (m.includes("ya fue resuelta") || m.includes("ya no está vigente")) {
    return { text: "Esta invitación ya fue resuelta o ya no está vigente. Si la necesitas, pídele una nueva a quien te invitó.", link: "home" };
  }
  // 409 = la invitación ya no está disponible (ya resuelta); otros 4xx desconocidos dejan reintentar.
  return { text: DECIDE_ERROR_FALLBACK, link: "home" };
}

type Phase = "loading" | "ready" | "deciding" | "declined" | "error";

export default function Invitations() {
  const [params] = useSearchParams();
  const invitationId = params.get("invitation_id");
  const navigate = useNavigate();
  const { refreshSession } = useAuth();

  const [phase, setPhase] = useState<Phase>("loading");
  const [info, setInfo] = useState<InvitationInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [decideError, setDecideError] = useState<string | null>(null);
  const [decideLink, setDecideLink] = useState<DecideLink>(null);
  const decideErrorRef = useRef<HTMLElement>(null);

  // Al decidir, el botón pulsado se deshabilita y el foco caería en body: pasa al mensaje de error.
  useEffect(() => {
    if (decideError && phase === "ready") decideErrorRef.current?.focus();
  }, [decideError, phase]);

  useEffect(() => {
    if (!invitationId) {
      setLoadError("Al enlace le falta información. Abre otra vez el enlace completo que recibiste.");
      setPhase("error");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `${DECIDE_INVITATION_URL}?invitation_id=${encodeURIComponent(invitationId)}`,
          { credentials: "include" }
        );
        if (cancelled) return;
        if (res.status === 401) {
          redirectToLogin();
          return;
        }
        if (res.status === 403) {
          setLoadError("Esta invitación no es tuya. Para verla, ingresa con el correo que la recibió.");
          setPhase("error");
          return;
        }
        if (res.status === 404) {
          setLoadError("Esta invitación no existe o ya no está disponible. Pídele una nueva a quien te invitó.");
          setPhase("error");
          return;
        }
        if (!res.ok) {
          setLoadError("No se pudo cargar la invitación. Abre de nuevo el enlace en unos minutos.");
          setPhase("error");
          return;
        }
        const data = (await res.json()) as InvitationInfo;
        setInfo(data);
        setPhase("ready");
      } catch {
        if (!cancelled) {
          setLoadError("No se pudo cargar la invitación. Revisa tu conexión y abre de nuevo el enlace.");
          setPhase("error");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [invitationId]);

  const w = entityWords(info?.target_type === "fund");

  const decide = async (decision: "accept" | "decline") => {
    if (!invitationId) return;
    setPhase("deciding");
    setDecideError(null);
    setDecideLink(null);
    try {
      const res = await fetch(DECIDE_INVITATION_URL, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitation_id: invitationId, decision }),
      });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        let serverMessage: unknown = null;
        try {
          serverMessage = (await res.json())?.error;
        } catch {
          // sin cuerpo legible: se usa el texto fijo por estado
        }
        const { text, link } = decideErrorText(res.status, serverMessage, w.noun);
        setDecideError(text);
        // Configuración solo ayuda cuando la persona ya pertenece a otra organización; el resto vuelve al inicio o reintenta.
        setDecideLink(link);
        setPhase("ready");
        return;
      }
      if (decision === "accept") {
        // El company_id/fund_id nuevo vive en Firestore pero todavía no en la
        // cookie — sin este refresh, el dashboard trata a la persona como si
        // siguiera sin organización.
        await refreshSession();
        navigate("/dashboard", { replace: true });
        return;
      }
      setPhase("declined");
    } catch {
      setDecideError("No pudimos procesar tu decisión. Revisa tu conexión y vuelve a intentar.");
      setDecideLink(null);
      setPhase("ready");
    }
  };

  return (
    <AuthShell>
        <BrandHeader />
        {phase === "loading" ? (
          <LoadingState variant="inline" label="Cargando invitación…" className="text-center" />
        ) : phase === "error" ? (
          <div>
            <AuthTitle long title="No pudimos abrir la invitación" subtitle={<span role="alert">{loadError}</span>} />
            <Button variant="primary" size="lg" className="w-full" onClick={() => navigate("/")}>
              Ir a la plataforma
            </Button>
          </div>
        ) : phase === "declined" ? (
          <div>
            <AuthTitle long title="Rechazaste la invitación" subtitle={`No te uniste a ${w.demonstrative} ${w.noun}. Si fue un error, pide una invitación nueva a quien te invitó.`} />
            <Button variant="primary" size="lg" className="w-full" onClick={() => navigate("/")}>Ir a la plataforma</Button>
          </div>
        ) : info && info.status !== "pending" ? (
          <div>
            <AuthTitle
              long
              title={
                info.status === "expired"
                  ? "Esta invitación venció"
                  : info.status === "accepted"
                    ? "Ya aceptaste esta invitación"
                    : "Ya rechazaste esta invitación"
              }
              subtitle={
                info.status === "expired"
                  ? `${info.invited_by_name} te invitó a unirte a ${info.target_name}. Pídele que te envíe una invitación nueva.`
                  : info.status === "accepted"
                    ? `${info.invited_by_name} te invitó a unirte a ${info.target_name}. Sigue desde la plataforma.`
                    : `${info.invited_by_name} te invitó a unirte a ${info.target_name}. Si cambiaste de idea, pídele una invitación nueva.`
              }
            />
            <Button variant="primary" size="lg" className="w-full" onClick={() => navigate("/")}>Ir a la plataforma</Button>
          </div>
        ) : (
          info && (
            <div className="space-y-6">
              <div className="text-center">
                {/* Título de más de una línea: va en Inter, no en la serif. */}
                <h1 className="text-lg font-semibold tracking-heading text-text">
                  {info.invited_by_name} te invitó a unirte a {info.target_name}
                </h1>
                <p className="text-base text-text-secondary mt-2">
                  Vas a formar parte de {w.demonstrative} {w.noun} como miembro.
                </p>
                {info.target_type === "company" && (
                  <p className="text-base text-text-secondary mt-3" data-testid="member-notice">
                    {MEMBER_PERMISSIONS_NOTICE}
                  </p>
                )}
              </div>

              {decideError && (
                <Card ref={decideErrorRef} tabIndex={-1} className="items-center text-center outline-none focus-visible:shadow-focus" aria-live="polite">
                  <p className="flex items-start gap-2 text-base text-danger">
                    <AlertCircle size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                    <span>{decideError}</span>
                  </p>
                  {decideLink === "settings" && (
                    <ActionLink asChild>
                      <Link to="/settings">Ir a Configuración</Link>
                    </ActionLink>
                  )}
                  {decideLink === "home" && (
                    <ActionLink asChild>
                      <Link to="/">Volver al inicio</Link>
                    </ActionLink>
                  )}
                </Card>
              )}

              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button
                  onClick={() => decide("decline")}
                  disabled={phase === "deciding"}
                >
                  Rechazar invitación
                </Button>
                <Button variant="primary" onClick={() => decide("accept")} disabled={phase === "deciding"}>
                  {phase === "deciding" ? "Procesando…" : "Aceptar invitación"}
                </Button>
              </div>
            </div>
          )
        )}
        <PublicLegalLinks className="mt-8" />
    </AuthShell>
  );
}
