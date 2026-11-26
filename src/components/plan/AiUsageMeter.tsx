import { aiMeterModel, creditAudience, type AiCreditsView, type CreditAudience } from "@/lib/aiCredits";
import { useAuth } from "@/contexts/AuthContext";
import { TextWithContactLink } from "@/components/plan/AiUsageLine";
import { UsageMeter } from "@/components/plan/UsageMeter";

/** Consumo de IA del mes de la propia cuenta: barra y texto. Cifras solo del servidor; el admin (exento) no ve barra. */
export function AiUsageMeter({ credits, audience, compact = false, className, ...rest }: { credits: AiCreditsView; /** Quién mira; si falta sale de la sesión. */ audience?: CreditAudience; compact?: boolean; className?: string; "data-testid"?: string }) {
  const { role, is_owner } = useAuth();
  const model = aiMeterModel(credits, audience ?? creditAudience(role, is_owner));
  if (!model.visible) return null;
  return (
    <UsageMeter
      label={model.label}
      used={model.used}
      limit={model.limit}
      notConfigured={model.notConfigured}
      summary={<TextWithContactLink text={model.summary} />}
      note={model.note ? <TextWithContactLink text={model.note} /> : undefined}
      compact={compact}
      className={className}
      {...rest}
    />
  );
}
