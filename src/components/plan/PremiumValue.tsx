import type { ReactNode } from "react";
import { ArrowDown, ArrowRight, Check, ShieldCheck } from "lucide-react";
import { SectionCard } from "@/components/SectionCard";
import { TextWithContactLink } from "@/components/plan/AiUsageLine";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  ASSISTANT_EXAMPLE_MEMBER,
  ASSISTANT_EXAMPLE_OWNER,
  BASIC_FEATURES,
  BASIC_FEATURES_OWNER_EXTRA,
  COMPARE_FOOTER,
  COMPARE_ROWS,
  STORAGE_ROW_NAME,
  PREMIUM_FEATURES,
  STAYS_YOURS,
  VALUE_HERO,
  type PlanFeatureRow,
} from "@/lib/planCopy";
import { PLAN_CONTACT_EMAIL } from "@/lib/plans";

// Piezas de la página "Tu plan" de la startup .
// Colores solo por tokens (con modo oscuro). Movimiento: fade con transform/opacity, apagado con prefers-reduced-motion.

/** Bloque principal y único destacado: el contraste entre la carga manual y la lectura de planillas con Premium. */
export function PremiumValueHero({ children }: { children?: ReactNode }) {
  return (
    <SectionCard padding="lg" className="border-primary/40 animate-fade-in motion-reduce:animate-none">
      <h2 id="premium-value-title" className="max-w-[32ch] text-xl font-medium tracking-tight text-foreground">
        {VALUE_HERO.title}
      </h2>
      <p className="mt-2 max-w-prose text-sm text-muted-foreground">{VALUE_HERO.lead}</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-surface p-4">
          <h3 className="text-sm font-medium text-muted-foreground">{VALUE_HERO.todayTitle}</h3>
          <ul className="mt-3 space-y-2.5 text-sm text-foreground">
            {VALUE_HERO.today.map((t) => (
              <li key={t} className="flex gap-2.5">
                <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/60" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-primary/30 bg-primary-subtle/40 p-4">
          <h3 className="text-sm font-medium text-primary-dark">{VALUE_HERO.premiumTitle}</h3>
          <ul className="mt-3 space-y-2.5 text-sm text-foreground">
            {VALUE_HERO.premium.map((t) => (
              <li key={t} className="flex gap-2.5">
                <Check size={16} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0 text-primary-dark" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <SpreadsheetIllustration />
      {children && <div className="mt-6 space-y-4">{children}</div>}
    </SectionCard>
  );
}

const SAMPLE_ROWS = [
  { month: "Ene 2026", sales: "12.400", clients: "41", costs: "9.800" },
  { month: "Feb 2026", sales: "13.100", clients: "44", costs: "10.200" },
  { month: "Mar 2026", sales: "13.900", clients: "47", costs: "10.050" },
];

const cell = "border border-border px-2.5 py-1.5 text-right";
const highlighted = "border-primary/50 bg-primary-subtle text-foreground";

/**
 * Fragmento de planilla con datos de ejemplo y la propuesta que haría la plataforma. Marcado como ilustración:
 * no son datos de la startup ni una lectura real.
 */
function SpreadsheetIllustration() {
  return (
    <figure className="mt-6 rounded-lg border border-border bg-background p-4" data-testid="spreadsheet-illustration">
      <figcaption className="text-xs text-muted-foreground">Ilustración con datos de ejemplo. No son tus datos.</figcaption>
      <div className="mt-3 flex flex-col items-start gap-3 md:flex-row md:items-center">
        <div className="max-w-full overflow-x-auto">
          <table className="border-collapse text-xs tabular-nums text-foreground">
            <caption className="sr-only">Planilla de ejemplo con la columna Ventas marcada</caption>
            <thead>
              <tr aria-hidden="true" className="text-muted-foreground">
                <td className="px-2.5 pb-1 text-center font-normal">A</td>
                <td className="px-2.5 pb-1 text-center font-normal text-primary-dark">B</td>
                <td className="px-2.5 pb-1 text-center font-normal">C</td>
                <td className="px-2.5 pb-1 text-center font-normal">D</td>
              </tr>
              <tr>
                <th scope="col" className={`${cell} bg-surface text-left font-medium`}>Mes</th>
                <th scope="col" className={`${cell} ${highlighted} font-medium`}>Ventas (USD)</th>
                <th scope="col" className={`${cell} bg-surface font-medium`}>Clientes</th>
                <th scope="col" className={`${cell} bg-surface font-medium`}>Gastos (USD)</th>
              </tr>
            </thead>
            <tbody>
              {SAMPLE_ROWS.map((r) => (
                <tr key={r.month}>
                  <th scope="row" className={`${cell} text-left font-normal text-muted-foreground`}>{r.month}</th>
                  <td className={`${cell} ${highlighted}`}>{r.sales}</td>
                  <td className={cell}>{r.clients}</td>
                  <td className={cell}>{r.costs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ArrowDown size={16} aria-hidden="true" className="ml-8 shrink-0 text-primary-dark md:hidden" />
        <ArrowRight size={16} aria-hidden="true" className="hidden shrink-0 text-primary-dark md:block" />
        <div
          className="rounded-lg border border-primary/40 bg-card px-3 py-2.5 animate-fade-in motion-reduce:animate-none"
          style={{ animationDelay: "240ms", animationFillMode: "both" }}
        >
          <p className="text-[0.6875rem] uppercase tracking-wide text-muted-foreground">Propuesta de la plataforma</p>
          <p className="mt-0.5 text-sm text-foreground">La columna Ventas va a la métrica Ingresos mensuales</p>
        </div>
      </div>
    </figure>
  );
}

export function StaysYours() {
  return (
    <section aria-labelledby="stays-yours-title" className="border-l-2 border-primary/40 py-1 pl-4">
      <h2 id="stays-yours-title" className="text-sm font-medium text-foreground">
        {STAYS_YOURS.title}
      </h2>
      <ul className="mt-3 space-y-2 text-sm text-foreground">
        {STAYS_YOURS.items.map((t) => (
          <li key={t} className="flex gap-2.5">
            <ShieldCheck size={16} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0 text-muted-foreground" />
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** La fila de espacio toma el valor del plan vigente que entrega el servidor; las demás filas son texto fijo. */
function withStorage(row: PlanFeatureRow, storage?: { basic: string; premium: string }): PlanFeatureRow {
  return row.name === STORAGE_ROW_NAME && storage ? { ...row, basic: storage.basic, premium: storage.premium } : row;
}

/**
 * Lo que incluye el plan, con la comparación completa plegada. Con Premium la lista suma lo de Premium (UX-4) y cambia el título.
 * `owner` agrega el Asistente que crea métricas y Reportes (solo en la vista de quien gestiona el plan).
 */
export function IncludedFeatures({ premium = false, owner = false, storage }: { premium?: boolean; owner?: boolean; storage?: { basic: string; premium: string } }) {
  const features = [...BASIC_FEATURES, ...(owner ? BASIC_FEATURES_OWNER_EXTRA : []), ...(premium ? PREMIUM_FEATURES : [])];
  return (
    <SectionCard title={premium ? "Qué incluye tu plan" : "Lo que ya tienes en Basic"}>
      <ul className="grid gap-x-6 gap-y-2 text-sm text-foreground sm:grid-cols-2">
        {features.map((f) => (
          <li key={f} className="flex items-center gap-2.5">
            <Check size={14} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-muted-foreground" />
            <span>{f}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 max-w-prose text-sm text-muted-foreground">{owner ? ASSISTANT_EXAMPLE_OWNER : ASSISTANT_EXAMPLE_MEMBER}</p>
      <Accordion type="single" collapsible className="mt-4 border-t border-border">
        <AccordionItem value="compare" className="border-b-0">
          <AccordionTrigger className="min-h-11 py-3 text-sm hover:no-underline">Comparar planes</AccordionTrigger>
          <AccordionContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Funciones de cada plan</caption>
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pr-4 text-left font-normal">Función</th>
                    <th scope="col" className="py-2 pr-4 text-left font-normal">Basic</th>
                    <th scope="col" className="py-2 text-left font-normal">Premium</th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARE_ROWS.map((row) => {
                    const f = withStorage(row, storage);
                    return (
                      <tr key={f.name} className="border-t border-border">
                        <th scope="row" className="py-2.5 pr-4 text-left font-normal text-foreground">{f.name}</th>
                        <td className="py-2.5 pr-4 text-foreground">{f.basic}</td>
                        <td className="py-2.5 text-foreground">{f.premium}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-sm font-medium text-foreground">{COMPARE_FOOTER.yours}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              <TextWithContactLink text={`${COMPARE_FOOTER.contact} ${PLAN_CONTACT_EMAIL}.`} subject="Más espacio o lectura de archivos con IA" />
            </p>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </SectionCard>
  );
}
