import { useRef, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { LoadingState } from "@/components/LoadingState";
import { useMyFundProfile, type FundProfile } from "@/lib/fundProfile";
import { isFundOnboardingSkipped, isFundProfileRowDismissed } from "@/lib/onboardingState";

/** Una sola condición para "este fondo nuevo pasa por el onboarding": perfil totalmente vacío, sin visto y sin fila descartada. */
function shouldOnboardFund(profile: Pick<FundProfile, "vertical" | "description">, fundId: string): boolean {
  if (profile.vertical || profile.description) return false;
  return !(isFundOnboardingSkipped(fundId) || isFundProfileRowDismissed(fundId));
}

type Decision = "pending" | "redirect" | "none";

function useFundOnboardingDecision(fundId: string): Decision {
  const query = useMyFundProfile(true);
  // Ya visto o con la fila descartada nunca irá al onboarding: no espera al perfil (la regla de hooks pide llamarlo siempre).
  if (isFundOnboardingSkipped(fundId) || isFundProfileRowDismissed(fundId)) return "none";
  if (query.isError) return "none";
  // Sin datos todavía: no se sabe si el fondo es nuevo. Solo cuenta mientras se lee, nunca si ya falló.
  if (query.isLoading || !query.data) return query.isLoading ? "pending" : "none";
  if (!shouldOnboardFund(query.data, fundId)) return "none";
  // Caché que se está refrescando: ni se afirma que falte nada ni se muestra el vacío.
  return query.isFetching ? "pending" : "redirect";
}

/**
 * Primer ingreso del dueño de un fondo nuevo: sin startups conectadas (quien lo monta lo garantiza) y con el perfil
 * totalmente vacío (ni vertical ni descripción), pasa una vez por el onboarding. FundOwnerOnboarding marca "visto" al mostrarse,
 * así que cualquier salida (botón, enlace, otra pestaña) no vuelve a rebotar. Un fondo con algún campo cargado o que
 * descartó la fila no se redirige. Si el perfil falla o está refrescándose, no se redirige.
 * Para el resto de roles no se monta ni la consulta.
 */
export function FundOnboardingRedirect() {
  const { role, fund_id, is_owner } = useAuth();
  if (!(role === "investor" && fund_id && is_owner)) return null;
  return <OwnerRedirect fundId={fund_id} />;
}

function OwnerRedirect({ fundId }: { fundId: string }) {
  return useFundOnboardingDecision(fundId) === "redirect" ? <Navigate to="/onboarding?next=%2Foverview" replace /> : null;
}

/**
 * Mientras se decide si el dueño de un fondo nuevo va al onboarding, no se muestra el contenido (el vacío con sus acciones):
 * se vería un instante y se podría pulsar antes del salto. Con perfil fallido, parcial o completo se muestra como siempre.
 */
export function FundOnboardingGate({ children }: { children: ReactNode }) {
  const { role, fund_id, is_owner } = useAuth();
  if (!(role === "investor" && fund_id && is_owner)) return <>{children}</>;
  return <OwnerGate fundId={fund_id}>{children}</OwnerGate>;
}

function OwnerGate({ fundId, children }: { fundId: string; children: ReactNode }) {
  const decision = useFundOnboardingDecision(fundId);
  // Una vez decidido que no hay salto, se queda así: los hijos montan sus propias consultas del perfil y, si falló,
  // las reintentan; sin este pestillo el vacío se desmontaría y volvería a cargar en bucle.
  const settled = useRef(false);
  if (decision === "none") settled.current = true;
  if (!settled.current) return <LoadingState variant="centered" className="py-12" />;
  return <>{children}</>;
}
