import { Link } from "react-router-dom";
import { Settings2 } from "lucide-react";
import { Button, Card } from "@/components/ds";
import { LoadError } from "@/components/LoadError";
import { useCompanySettings } from "@/hooks/useCompanySettings";
import { useStartup } from "@/hooks/useStartup";

const LABELS: Record<string, string> = {
  timezone: "huso horario",
  number_format: "formato de números",
  base_currency: "moneda base",
};

/**
 * Pide los datos regionales (D74) y, si faltan, la etapa y el modelo de negocio (spec 6.12) que le faltan a la startup.
 * Va aparte de la guía de primeros pasos: "Ocultar guía" no la esconde. Se muestra solo al dueño
 * mientras el servidor diga que falta algo (`missing`), no según `configured`.
 */
export function CompleteSettingsCard({ isOwner }: { isOwner: boolean }) {
  const { settings, isLoading, error, refetch } = useCompanySettings();
  const { startup } = useStartup();
  if (!isOwner || isLoading) return null;
  if (error) {
    const status = (error as { status?: number | null }).status ?? null;
    // Un 401 ya lleva a login y un 403 no es un caso del dueño: ninguno es "no falta nada" ni vale un aviso.
    if (status === 401 || status === 403) return null;
    return (
      <Card>
        <LoadError what="la configuración de tu startup" status={status} onRetry={() => void refetch()} bordered={false} className="p-0" />
      </Card>
    );
  }
  if (!settings) return null;
  // Etapa y modelo solo se piden al dueño y solo cuando la ficha ya cargó (sin ficha no se sabe qué falta).
  const profileMissing = startup ? [!startup.stage && "etapa", !startup.business_model && "modelo de negocio"].filter((x): x is string => !!x) : [];
  if (settings.missing.length === 0 && profileMissing.length === 0) return null;

  const faltan = [...profileMissing, ...settings.missing.map((m) => LABELS[m] ?? m)].join(", ");
  const paso = profileMissing.length > 0 ? 1 : 2;
  return (
    <Card aria-label="Configuración pendiente">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <Settings2 size={16} strokeWidth={1.5} className="mt-1 text-text-secondary shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-base font-medium text-text">Completa la configuración de tu startup</p>
            <p className="text-base text-text-secondary">Falta: {faltan}. Así tu perfil y tus cifras se leen bien.</p>
          </div>
        </div>
        <div className="shrink-0">
          <Button asChild variant="secondary" size="sm">
            <Link to={`/onboarding?paso=${paso}&next=%2Fdashboard`}>Completar configuración</Link>
          </Button>
        </div>
      </div>
    </Card>
  );
}
