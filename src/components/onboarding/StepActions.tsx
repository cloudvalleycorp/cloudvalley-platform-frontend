import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ds";

/** Acciones secundarias de un paso del onboarding, bajo el botón principal: Atrás a la izquierda y la salida (Completar después, Omitir o Ir al inicio) a la derecha. Botones discretos, no enlaces sueltos. */
export function StepActions({
  onBack,
  onSkip,
  skipTo,
  skipLabel = "Completar después",
  disabled = false,
}: {
  onBack?: () => void;
  onSkip?: () => void;
  skipTo?: string;
  skipLabel?: string;
  disabled?: boolean;
}) {
  return (
    <div className={onBack ? "flex items-center justify-between gap-2" : "flex items-center justify-center gap-2"}>
      {onBack && (
        <Button type="button" variant="ghost" icon={<ArrowLeft aria-hidden="true" />} onClick={onBack} disabled={disabled}>
          Atrás
        </Button>
      )}
      {skipTo ? (
        <Button asChild variant="ghost">
          <Link to={skipTo}>{skipLabel}</Link>
        </Button>
      ) : (
        <Button type="button" variant="ghost" onClick={onSkip} disabled={disabled}>
          {skipLabel}
        </Button>
      )}
    </div>
  );
}
