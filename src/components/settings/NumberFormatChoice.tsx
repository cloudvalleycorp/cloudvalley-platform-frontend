import { Badge } from "@/components/ds";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { NumberFormat } from "@/lib/companySettings";
import { FORMAT_PREVIEW } from "@/lib/onboardingRegion";
import styles from "./regional.module.css";

export const NUMBER_FORMAT_OPTIONS: { value: NumberFormat; hint: string }[] = [
  { value: "es", hint: "Punto para miles, coma para decimales" },
  { value: "en", hint: "Coma para miles, punto para decimales" },
];

/**
 * Elegir cómo se escriben los números (selección única en tarjetas, components.md). Nunca llega pre-marcado:
 * la opción detectada solo lleva "Sugerido", porque un formato mal inferido cambia las cifras sin dar error.
 */
export function NumberFormatChoice({
  idPrefix,
  value,
  suggested,
  onChange,
  disabled,
  describedBy,
}: {
  idPrefix: string;
  value: NumberFormat | null;
  suggested: NumberFormat | null;
  onChange: (f: NumberFormat) => void;
  disabled?: boolean;
  describedBy?: string;
}) {
  return (
    <RadioGroup
      value={value ?? ""}
      onValueChange={(v) => onChange(v as NumberFormat)}
      disabled={disabled}
      aria-label="Formato de números"
      aria-describedby={describedBy}
      className="auto-rows-fr sm:grid-cols-2"
    >
      {NUMBER_FORMAT_OPTIONS.map((o) => {
        const id = `${idPrefix}-${o.value}`;
        return (
          <label
            key={o.value}
            htmlFor={id}
            className={`flex ${styles.choiceCard} cursor-pointer items-start gap-2 rounded-btn border border-border-control bg-bg px-3 py-2 text-base hover:border-border-strong has-[[data-state=checked]]:border-text has-[:focus-visible]:shadow-focus has-[:disabled]:cursor-not-allowed has-[:disabled]:hover:border-border-control`}
          >
            <RadioGroupItem id={id} value={o.value} className="mt-1 shrink-0 focus-visible:shadow-none" />
            <span className="min-w-0">
              <span className={`flex flex-wrap items-center gap-2 ${styles.exampleLine}`}>
                <span className="font-medium tabular-nums text-text">{FORMAT_PREVIEW[o.value]}</span>
                {suggested === o.value && <Badge variant="neutral">Sugerido</Badge>}
              </span>
              <span className="block text-xs text-text-secondary">{o.hint}</span>
            </span>
          </label>
        );
      })}
    </RadioGroup>
  );
}
