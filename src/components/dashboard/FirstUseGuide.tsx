import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle } from "lucide-react";
import { ActionLink, Button, Card } from "@/components/ds";
import { SkeletonSection } from "@/components/SkeletonSection";
import { LoadError } from "@/components/LoadError";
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
export function FirstUseGuide({
  companyId,
  isOwner,
  alwaysVisible = false,
  writeBlocked = null,
}: {
  companyId: string;
  isOwner: boolean;
  /** Sin datos la guía es lo único de la pantalla: se muestra aunque se haya ocultado antes. */
  alwaysVisible?: boolean;
  writeBlocked?: string | null;
}) {
  const [stored, setHidden] = useState(() => readHidden(companyId));
  const hidden = stored && !alwaysVisible;
  const progress = useFirstUseProgress(companyId, isOwner, !hidden);
  useUnauthorizedRedirect(progress.errorStatus);

  if (hidden) return null;
  if (progress.isError) {
    if (progress.errorStatus === 401) return null;
    return (
      <Card>
        <LoadError what="la guía de primeros pasos" status={progress.errorStatus} onRetry={progress.retry} bordered={false} className="p-0" />
      </Card>
    );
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
        : { id: "share", label: "Conéctate a un fondo", to: "/conexiones", done: false }
    );
  }
  if (steps.every((s) => s.done)) return null;

  // Regla única: solo el primer paso pendiente es botón lleno; los demás son enlaces de texto.
  const firstPendingId = steps.find((s) => !s.done)?.id;

  const hide = () => {
    setHidden(true);
    try {
      localStorage.setItem(storageKey(companyId), "1");
    } catch {
      // sin localStorage la guía se oculta igual en esta sesión
    }
  };

  return (
    <Card aria-labelledby="primeros-pasos-titulo">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="primeros-pasos-titulo" className="text-md font-medium text-text-secondary">
          Primeros pasos
        </h2>
        {/* Sin datos cargados la guía es lo único de la pantalla: ocultarla la dejaría vacía. */}
        {progress.hasValue && (
          <Button variant="ghost" size="sm" onClick={hide}>
            Ocultar guía
          </Button>
        )}
      </div>
      {!progress.hasValue && (
        <p className="text-base text-text-secondary">
          Cuando cargues tus primeras métricas verás aquí cómo está tu startup y qué hacer ahora.
        </p>
      )}
      {writeBlocked && <p className="text-base text-text-secondary">{writeBlocked}</p>}
      <ol className="space-y-2">
        {steps.map((s) => (
          <li key={s.id} aria-label={s.label} className="flex items-center gap-3 min-h-btn-lg">
            {s.done ? (
              <CheckCircle2 size={16} strokeWidth={1.5} className="text-text shrink-0" aria-hidden="true" />
            ) : (
              <Circle size={16} strokeWidth={1.5} className="text-text-secondary shrink-0" aria-hidden="true" />
            )}
            <div className="flex-1 min-w-0">
              {s.done || (writeBlocked && s.to !== "/conexiones") ? (
                // En solo lectura no se ofrece una acción que el servidor va a rechazar. Conectar un fondo sigue permitido.
                <span className="text-base text-text-secondary">{s.label}</span>
              ) : s.id === firstPendingId ? (
                <Button asChild variant="primary" size="sm" className="max-w-full">
                  <Link to={s.to}>{s.label}</Link>
                </Button>
              ) : (
                <ActionLink asChild>
                  <Link to={s.to}>{s.label}</Link>
                </ActionLink>
              )}
            </div>
            <span className="sr-only">{s.done ? "Hecho" : "Pendiente"}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
