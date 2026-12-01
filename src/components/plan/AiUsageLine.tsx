import { describeAiUsage, type AiCreditsView } from "@/lib/aiCredits";
import { PLAN_CONTACT_EMAIL, planContactMailto } from "@/lib/plans";

/** Texto con la dirección del equipo como enlace mailto cuando lo menciona. */
export function TextWithContactLink({ text, subject = "Más consultas de IA" }: { text: string; subject?: string }) {
  // La dirección no se muestra: "escríbenos a team@..." se vuelve el enlace "escríbenos" (o "Escríbenos" al inicio de frase).
  const pattern = new RegExp(`(?:(escr[ií]b(?:enos|e))\\s+a\\s+)?${PLAN_CONTACT_EMAIL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "gi");
  const out: JSX.Element[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text)) !== null) {
    out.push(<span key={`t${last}`}>{text.slice(last, m.index)}</span>);
    const atStart = m.index === 0 || /[.!?]\s*$/.test(text.slice(0, m.index));
    out.push(
      <a key={`l${m.index}`} href={planContactMailto(subject)} className="font-medium text-text underline">
        {(m[1] ? m[1][0] === "E" : atStart) ? "Escríbenos" : "escríbenos"}
      </a>,
    );
    last = m.index + m[0].length;
  }
  out.push(<span key="end">{text.slice(last)}</span>);
  return <>{out}</>;
}

/** Línea de uso de IA con la dirección del equipo como enlace mailto cuando el texto la menciona. Trato de tú (D104). */
export function AiUsageLine({ credits, showNumbers, className, ...rest }: { credits: AiCreditsView; showNumbers: boolean; className?: string; "data-testid"?: string }) {
  return (
    <p className={className} {...rest}>
      <TextWithContactLink text={describeAiUsage(credits, showNumbers)} />
    </p>
  );
}
