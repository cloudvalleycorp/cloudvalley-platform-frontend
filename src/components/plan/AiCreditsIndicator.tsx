import { useEffect, useRef } from "react";
import { aiContactSentence, aiMeterModel, creditAudience } from "@/lib/aiCredits";
import { usePlanUsage } from "@/hooks/usePlanUsage";
import { TextWithContactLink } from "@/components/plan/AiUsageLine";
import { UsageMeter } from "@/components/plan/UsageMeter";

/**
 * Indicador compacto del mismo dato de "Tu plan", donde se gasta la IA (panel del Asistente, lectura de planillas).
 * Muestra lo que queda y avisa al acercarse al tope. Si el servidor no entrega cifras (cargando, error, sin tope
 * configurado, cuenta exenta) no muestra nada: no infiere ni inventa un restante.
 */
export function AiCreditsIndicator({ className, refreshKey }: { className?: string; /** Al cambiar, vuelve a pedir el dato (p. ej. después de cada respuesta del Asistente). */ refreshKey?: number }) {
  const { data, role, isOwner, refetch } = usePlanUsage();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);
  const credits = data?.ai_credits;
  if (!credits || (credits.state !== "ok" && credits.state !== "exhausted")) return null;
  const audience = creditAudience(role, isOwner);
  const model = aiMeterModel(credits, audience);
  if (model.used === null || model.limit === null) return null;
  const left = Math.max(0, typeof credits.remaining === "number" ? credits.remaining : model.limit - model.used);
  const summary = credits.state === "ok" ? `Te quedan ${left.toLocaleString("es-AR")} de ${model.limit.toLocaleString("es-AR")} consultas de IA este mes.` : model.summary;
  return (
    <UsageMeter
      compact
      label="Consultas de IA"
      used={model.used}
      limit={model.limit}
      summary={<TextWithContactLink text={summary} />}
      note={model.note ? <TextWithContactLink text={credits.state === "ok" ? aiContactSentence(audience) : model.note} /> : undefined}
      className={className}
      data-testid="ai-credits-indicator"
    />
  );
}
