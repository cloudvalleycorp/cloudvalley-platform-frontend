import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle } from "lucide-react";
import { SectionCard } from "@/components/SectionCard";
import { SkeletonSection } from "@/components/SkeletonSection";
import { LoadError } from "@/components/LoadError";
import { Button } from "@/components/ui/button";
import { useUnauthorizedRedirect } from "@/hooks/useUnauthorizedRedirect";
import { useFirstUseProgress } from "@/hooks/useFirstUseProgress";

const storageKey = (companyId: string) => `cv_first_use_guide_hidden:${companyId}`;

function readHidden(companyId: string): boolean {
  try {
    return localStorage.getItem(storageKey(companyId)) === "1";
  } catch {
    return false;
  }
}

type Step = { id: string; label: string; to: string; done: boolean };

/**
 * Guía de primer uso (D61): tres pasos con el estado real de la startup. Desaparece al completarse
 * y se puede ocultar. El paso de compartir solo lo ve el dueño (D57).
 */
export function FirstUseGuide({ companyId, isOwner }: { companyId: string; isOwner: boolean }) {
  const [hidden, setHidden] = useState(() => readHidden(companyId));
  const progress = useFirstUseProgress(companyId, isOwner, !hidden);
  useUnauthorizedRedirect(progress.errorStatus);

  if (hidden) return null;
  if (progress.isError) {
    if (progress.errorStatus === 401) return null;
    return <LoadError what="la guía de primeros pasos" status={progress.errorStatus} onRetry={progress.retry} />;
  }
  if (progress.loading) return <SkeletonSection rows={3} columns={1} />;

  const steps: Step[] = [
    { id: "values", label: "Carga tus primeras métricas", to: "/metrics?tab=explorer", done: progress.hasValue },
    { id: "report", label: "Arma tu primer reporte", to: "/reporting", done: progress.hasReport },
  ];
  if (isOwner) {
    steps.push(
      progress.fundConnected || progress.hasShare
        ? { id: "share", label: "Compártelo con tu fondo", to: "/reporting", done: progress.hasShare }
        : { id: "share", label: "Conecta tu fondo", to: "/conexiones", done: false }
    );
  }
  if (steps.every((s) => s.done)) return null;

  const hide = () => {
    setHidden(true);
    try {
      localStorage.setItem(storageKey(companyId), "1");
    } catch {
      // sin localStorage la guía se oculta igual en esta sesión
    }
  };

  return (
    <SectionCard
      padding="sm"
      title="Primeros pasos"
      action={
        <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={hide}>
          Ocultar guía
        </Button>
      }
    >
      <ol className="space-y-2">
        {steps.map((s) => (
          <li key={s.id} aria-label={s.label} className="flex items-center gap-3 min-h-11">
            {s.done ? (
              <CheckCircle2 size={16} strokeWidth={1.5} className="text-success-dark shrink-0" aria-hidden="true" />
            ) : (
              <Circle size={16} strokeWidth={1.5} className="text-muted-foreground shrink-0" aria-hidden="true" />
            )}
            <div className="flex-1 min-w-0">
              {s.done ? (
                <span className="text-sm text-muted-foreground">{s.label}</span>
              ) : (
                <Button asChild size="sm" className="min-h-11 max-w-full">
                  <Link to={s.to}>{s.label}</Link>
                </Button>
              )}
            </div>
            <span className="text-xs text-muted-foreground shrink-0">{s.done ? "Hecho" : "Pendiente"}</span>
          </li>
        ))}
      </ol>
    </SectionCard>
  );
}
