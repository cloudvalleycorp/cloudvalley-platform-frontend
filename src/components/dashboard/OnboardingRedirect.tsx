import { Navigate } from "react-router-dom";
import { useStartup } from "@/hooks/useStartup";
import { useCompanySettings } from "@/hooks/useCompanySettings";
import { isOnboardingSkipped } from "@/lib/onboardingState";

/**
 * Startup recién creada sin pantalla (el canje del enlace mágico crea la empresa vacía): el dueño pasa
 * por el onboarding. "Recién creada" = sin industria cargada y con configuración pendiente. Si ya
 * eligió "Completar después", no se lo vuelve a forzar: queda la fila del Dashboard.
 */
export function OnboardingRedirect({ companyId, isOwner }: { companyId: string; isOwner: boolean }) {
  const { startup, loading } = useStartup();
  const { settings, isLoading } = useCompanySettings();
  if (!isOwner || loading || isLoading || !startup || !settings) return null;
  if (settings.missing.length === 0 || startup.industry || isOnboardingSkipped(companyId)) return null;
  return <Navigate to="/onboarding?next=%2Fdashboard" replace />;
}
