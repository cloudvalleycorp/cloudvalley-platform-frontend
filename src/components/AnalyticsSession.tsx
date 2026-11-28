import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { identifyUser, resetAnalytics, sectionPattern, track } from "@/lib/analytics";
import { needsLegalGate } from "@/lib/legal";

/**
 * Une la sesión con la analítica (D121): identifica con el id interno al iniciar sesión, reinicia al salir o cambiar de usuario e informa la
 * sección como patrón de ruta. Mientras la compuerta legal esté abierta no se identifica ni se captura nada. No pinta nada.
 */
export function AnalyticsSession() {
  const { user, loading, user_id, role, company_id, fund_id, is_owner, legal } = useAuth();
  const { pathname } = useLocation();
  const identified = !loading && !!user && !!user_id && !!role && !needsLegalGate(legal);
  const orgType = role === "user" && company_id ? "startup" : role === "investor" && fund_id ? "fund" : null;
  const orgId = orgType === "startup" ? company_id : orgType === "fund" ? fund_id : null;
  const section = sectionPattern(pathname);

  useEffect(() => {
    if (loading) return;
    if (!identified) {
      resetAnalytics();
      return;
    }
    identifyUser({ userId: user_id as string, role: role as string, orgType, orgId, isOwner: is_owner });
  }, [loading, identified, user_id, role, orgType, orgId, is_owner]);

  // Va después del efecto de identificación: la primera sección ya sale con la persona identificada.
  useEffect(() => {
    if (identified && section) track("section_viewed", { section });
  }, [identified, section, pathname, user_id]);

  return null;
}
