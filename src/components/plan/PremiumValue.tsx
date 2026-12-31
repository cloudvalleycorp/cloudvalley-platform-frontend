import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { Link } from "react-router-dom";
import { ActionLink } from "@/components/ds";
import { SectionCard } from "@/components/SectionCard";
import { AI_CAN_DO_LINK, ASSISTANT_FEATURE, ASSISTANT_FEATURE_OWNER, BASIC_FEATURES, PREMIUM_FEATURES, PREMIUM_OFFER } from "@/lib/planCopy";

// Piezas de "Tu plan" de la startup. Una pregunta: qué tengo hoy. Lo incluido se cuenta una sola vez y Premium es un único bloque corto.

function FeatureList({ items }: { items: readonly string[] }) {
  return (
    <ul className="space-y-2 text-base text-text">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2">
          <Check size={16} strokeWidth={1.75} aria-hidden="true" className="mt-1 shrink-0 text-text-secondary" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** Lo que la startup tiene hoy. `assistant` es false cuando el Asistente no está disponible: entonces no se lista. */
export function IncludedFeatures({ premium = false, owner = false, assistant = true }: { premium?: boolean; owner?: boolean; assistant?: boolean }) {
  const features = [...BASIC_FEATURES, ...(assistant ? [owner ? ASSISTANT_FEATURE_OWNER : ASSISTANT_FEATURE] : []), ...(premium ? PREMIUM_FEATURES : [])];
  return (
    <section aria-labelledby="included-title">
      <h3 id="included-title" className="mb-2 text-base font-medium text-text">
        Incluye
      </h3>
      <FeatureList items={features} />
      {premium && (
        <p className="mt-3 text-base text-text-secondary">
          <ActionLink asChild>
            <Link to="/settings/conexiones-ia">{AI_CAN_DO_LINK}</Link>
          </ActionLink>
        </p>
      )}
    </section>
  );
}

export function PremiumOffer({ assistant = true, children }: { assistant?: boolean; children?: ReactNode }) {
  return (
    <SectionCard title={PREMIUM_OFFER.title}>
      <p className="max-w-prose text-base text-text">{PREMIUM_OFFER.lead}</p>
      <p className="mb-2 mt-4 text-base text-text-secondary">{PREMIUM_OFFER.listTitle}</p>
      <FeatureList items={PREMIUM_OFFER.items} />
      {assistant && <p className="mt-4 text-base text-text">{PREMIUM_OFFER.moreAi}</p>}
      <p className="mt-4 text-base text-text-secondary">{PREMIUM_OFFER.keeps}</p>
      <p className="mt-4 text-base text-text-secondary">
        <ActionLink asChild>
          <Link to="/settings/conexiones-ia">{AI_CAN_DO_LINK}</Link>
        </ActionLink>
      </p>
      {children && <div className="mt-4">{children}</div>}
    </SectionCard>
  );
}
