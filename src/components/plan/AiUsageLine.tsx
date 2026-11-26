import { describeAiUsage, type AiCreditsView } from "@/lib/aiCredits";
import { PLAN_CONTACT_EMAIL, planContactMailto } from "@/lib/plans";

/** Texto con la dirección del equipo como enlace mailto cuando lo menciona. */
export function TextWithContactLink({ text, subject = "Más consultas de IA" }: { text: string; subject?: string }) {
  const parts = text.split(PLAN_CONTACT_EMAIL);
  return (
    <>
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 && (
            <a href={planContactMailto(subject)} className="font-medium text-primary-dark underline break-all">
              {PLAN_CONTACT_EMAIL}
            </a>
          )}
          {part}
        </span>
      ))}
    </>
  );
}

/** Línea de uso de IA con la dirección del equipo como enlace mailto cuando el texto la menciona. Trato de tú (D104). */
export function AiUsageLine({ credits, showNumbers, className, ...rest }: { credits: AiCreditsView; showNumbers: boolean; className?: string; "data-testid"?: string }) {
  return (
    <p className={className} {...rest}>
      <TextWithContactLink text={describeAiUsage(credits, showNumbers)} />
    </p>
  );
}
