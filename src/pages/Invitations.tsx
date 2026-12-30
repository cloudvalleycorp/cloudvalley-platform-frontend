import { PublicLegalLinks } from "@/components/legal/LegalParts";
import { redirectToLogin } from "@/lib/navigation";
import { useEffect, useState } from "react";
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
  const [decideSettingsLink, setDecideSettingsLink] = useState(false);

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
    setDecideSettingsLink(false);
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
        let msg = "No se pudo procesar tu decisión.";
        try {
          const data = await res.json();
          msg = data?.error ?? msg;
        } catch {
          // keep default
        }
        setDecideError(msg);
        // Solo un rechazo del servidor (4xx) se resuelve en Configuración; un 5xx se reintenta con los mismos botones.
        setDecideSettingsLink(res.status < 500);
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
      setDecideError("No se pudo procesar tu decisión. Revisa tu conexión y vuelve a intentar.");
      setDecideSettingsLink(false);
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
                <Card className="items-center text-center" aria-live="polite">
                  <p className="flex items-start gap-2 text-base text-danger">
                    <AlertCircle size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                    <span>{decideError}</span>
                  </p>
                  {decideSettingsLink && (
                    <ActionLink asChild>
                      <Link to="/settings">Ir a Configuración</Link>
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
