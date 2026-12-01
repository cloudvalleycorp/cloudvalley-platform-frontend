import { planContactMailto } from "@/lib/plans";

/** Un solo enlace discreto "Escríbenos" (mailto con asunto). No muestra la dirección ni ofrece copiarla. Trato de tú (D104). */
export function ContactAddress({ label, subject = "Consulta sobre mi plan" }: { label?: string; subject?: string }) {
  return (
    <p className="text-base text-text-secondary">
      {label ? `${label} ` : null}
      <a href={planContactMailto(subject)} className="text-text underline underline-offset-2 hover:no-underline">
        Escríbenos
      </a>
      .
    </p>
  );
}
