import { describeAiUsage, type AiCreditsView } from "@/lib/aiCredits";
import { PLAN_CONTACT_EMAIL, planContactMailto } from "@/lib/plans";

/** Línea de uso de IA con la dirección del equipo como enlace mailto cuando el texto la menciona. Trato de tú (D104). */
export function AiUsageLine({ credits, showNumbers, className, ...rest }: { credits: AiCreditsView; showNumbers: boolean; className?: string; "data-testid"?: string }) {
  const parts = describeAiUsage(credits, showNumbers).split(PLAN_CONTACT_EMAIL);
  return (
    <p className={className} {...rest}>
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 && (
            <a href={planContactMailto("Más consultas de IA")} className="font-medium text-primary-dark underline break-all">
              {PLAN_CONTACT_EMAIL}
            </a>
          )}
          {part}
        </span>
      ))}
    </p>
  );
}
