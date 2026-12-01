import { aiContactSentence, aiMeterModel, creditAudience, type AiCreditsView, type CreditAudience } from "@/lib/aiCredits";
import { useAuth } from "@/contexts/AuthContext";
import { TextWithContactLink } from "@/components/plan/AiUsageLine";
import { UsageMeter } from "@/components/plan/UsageMeter";

/** Consumo de IA del mes de la propia cuenta: barra y texto. Cifras solo del servidor; el admin (exento) no ve barra. */
export function AiUsageMeter({ credits, audience, compact = false, hideContact = false, className, ...rest }: { /** La pantalla ya ofrece su único contacto: el medidor no agrega otro. */ hideContact?: boolean; credits: AiCreditsView; /** Quién mira; si falta sale de la sesión. */ audience?: CreditAudience; compact?: boolean; className?: string; "data-testid"?: string }) {
  const { role, is_owner } = useAuth();
  const model = aiMeterModel(credits, audience ?? creditAudience(role, is_owner));
  if (!model.visible) return null;
  const who = audience ?? creditAudience(role, is_owner);
  const summary = hideContact ? model.summary.replace(/, o escríbenos a .+ para ampliar\./, ".") : model.summary;
  const note = hideContact && who !== "member" && model.note === aiContactSentence(who) ? null : model.note;
  return (
    <UsageMeter
      label={model.label}
      used={model.used}
      limit={model.limit}
      notConfigured={model.notConfigured}
      summary={<TextWithContactLink text={summary} />}
      note={note ? <TextWithContactLink text={note} /> : undefined}
      compact={compact}
      className={className}
      {...rest}
    />
  );
}
