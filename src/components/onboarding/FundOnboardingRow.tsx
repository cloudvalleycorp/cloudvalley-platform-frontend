import { Link } from "react-router-dom";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { isFundProfileComplete, useMyFundProfile } from "@/lib/fundProfile";

/**
 * Fila persistente del dueño del fondo en /overview mientras falte el perfil (spec 6.12): retoma el onboarding en el paso 1.
 * No depende de "Completar después": se va sola cuando hay vertical y descripción. Un miembro no la ve (solo el dueño edita el perfil).
 * Si no se pudo leer el perfil, no se afirma que falte nada: la fila no aparece.
 */
export function FundOnboardingRow() {
  const { role, fund_id, is_owner } = useAuth();
  // Solo el dueño del fondo pide el perfil: para el resto no se monta ni la consulta.
  if (!(role === "investor" && fund_id && is_owner)) return null;
  return <OwnerRow />;
}

function OwnerRow() {
  const { fund_name } = useAuth();
  const query = useMyFundProfile(true);
  if (query.isLoading || query.isError || !query.data) return null;
  if (isFundProfileComplete(query.data)) return null;

  const faltan = [!query.data.vertical && "la vertical", !query.data.description && "la descripción"].filter((x): x is string => !!x).join(" y ");
  return (
    <section className="border border-border rounded-lg bg-card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" aria-label="Perfil del fondo pendiente">
      <div className="flex items-start gap-3 min-w-0">
        <Settings2 size={16} strokeWidth={1.5} className="mt-1 text-muted-foreground shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm font-medium">Completa el perfil de {query.data.name || fund_name || "tu fondo"}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Falta {faltan}. Las startups lo ven cuando se conectan con tu fondo.</p>
        </div>
      </div>
      <Button asChild size="sm" className="min-h-11 shrink-0">
        <Link to="/onboarding?paso=1&next=%2Foverview">Completar perfil</Link>
      </Button>
    </section>
  );
}
