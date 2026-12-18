import { useState } from "react";
import { Link } from "react-router-dom";
import { Settings2 } from "lucide-react";
import { Button, Card } from "@/components/ds";
import { useAuth } from "@/contexts/AuthContext";
import { dismissFundProfileRow, isFundProfileRowDismissed } from "@/lib/onboardingState";
import { isFundProfileComplete, useMyFundProfile } from "@/lib/fundProfile";
import { cn } from "@/lib/utils";
import iconStyles from "@/styles/icon.module.css";

/**
 * Fila persistente del dueño del fondo en /overview mientras falte el perfil (spec 6.12): retoma el onboarding en el paso 1.
 * No depende de "Completar después": se va sola cuando hay vertical y descripción. Un miembro no la ve (solo el dueño edita el perfil).
 * "Ahora no" la oculta en este navegador (INV-38); el perfil se edita igual desde Configuración > Mi organización.
 * Si no se pudo leer el perfil, no se afirma que falte nada: la fila no aparece.
 */
export function FundOnboardingRow() {
  const { role, fund_id, is_owner } = useAuth();
  // Solo el dueño del fondo pide el perfil: para el resto no se monta ni la consulta.
  if (!(role === "investor" && fund_id && is_owner)) return null;
  return <OwnerRow />;
}

function OwnerRow() {
  const { fund_name, fund_id } = useAuth();
  const [dismissed, setDismissed] = useState(() => (fund_id ? isFundProfileRowDismissed(fund_id) : false));
  const query = useMyFundProfile(true);
  if (query.isLoading || query.isError || !query.data) return null;
  if (isFundProfileComplete(query.data) || dismissed) return null;

  const faltan = [!query.data.vertical && "la vertical", !query.data.description && "la descripción"].filter((x): x is string => !!x);
  return (
    <Card aria-label="Perfil del fondo pendiente">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <Settings2 className={cn(iconStyles.icon, "text-text-secondary")} aria-hidden="true" />
            <p className="text-base font-medium min-w-0">Completa el perfil de {query.data.name || fund_name || "tu fondo"}</p>
          </div>
          <p className="text-xs text-text-secondary mt-1">{faltan.length > 1 ? "Faltan" : "Falta"} {faltan.join(" y ")}. Las startups lo ven cuando se conectan con tu fondo.</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="order-2 sm:order-1"
            onClick={() => {
              if (fund_id) dismissFundProfileRow(fund_id);
              setDismissed(true);
            }}
          >
            Ahora no
          </Button>
          <Button asChild size="sm" className="order-1 sm:order-2">
            <Link to="/onboarding?paso=1&next=%2Foverview">Completar perfil</Link>
          </Button>
        </div>
      </div>
    </Card>
  );
}
