import { Link } from "react-router-dom";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
    return <LoadError what="la configuración de tu startup" status={status} onRetry={() => void refetch()} />;
  }
  if (!settings) return null;
  // Etapa y modelo solo se piden al dueño y solo cuando la ficha ya cargó (sin ficha no se sabe qué falta).
  const profileMissing = startup ? [!startup.stage && "etapa", !startup.business_model && "modelo de negocio"].filter((x): x is string => !!x) : [];
  if (settings.missing.length === 0 && profileMissing.length === 0) return null;

  const faltan = [...profileMissing, ...settings.missing.map((m) => LABELS[m] ?? m)].join(", ");
  const paso = profileMissing.length > 0 ? 1 : 2;
  return (
    <section className="border border-border rounded-lg bg-card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" aria-label="Configuración pendiente">
      <div className="flex items-start gap-3 min-w-0">
        <Settings2 size={16} strokeWidth={1.5} className="mt-1 text-muted-foreground shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm font-medium">Completa la configuración de tu startup</p>
          <p className="text-xs text-muted-foreground mt-0.5">Falta: {faltan}. Así tu perfil y tus cifras se leen bien.</p>
        </div>
      </div>
      <Button asChild size="sm" className="min-h-11 shrink-0">
        <Link to={`/onboarding?paso=${paso}&next=%2Fdashboard`}>Completar configuración</Link>
      </Button>
    </section>
  );
}
