// Valores sugeridos del onboarding. Son solo sugerencias: el formato de números
// nunca se guarda sin que la persona lo confirme, porque uno mal inferido cambia
// las cifras sin dar error ("1.234" se lee como 1234 o como 1,234).
import type { NumberFormat } from "@/lib/companySettings";
import { suggestCurrency as suggestCurrencyFor } from "@/lib/currencies";

export function suggestTimezone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** "es" = 1.234,56; "en" = 1,234.56. Un locale con otro separador (espacio, apóstrofe) no se adivina: devuelve null. */
export function suggestNumberFormat(locale?: string | null): NumberFormat | null {
  const loc = locale ?? (typeof navigator !== "undefined" ? navigator.language : undefined);
  if (!loc) return null;
  try {
    const out = new Intl.NumberFormat(loc).format(1234.5);
    if (out === "1.234,5") return "es";
    if (out === "1,234.5") return "en";
  } catch {
    // locale inválido
  }
  return null;
}

export const FORMAT_PREVIEW: Record<NumberFormat, string> = { es: "1.234,56", en: "1,234.56" };

/** Moneda sugerida solo si el huso define una única moneda; si no, null (sin valor prefijado en silencio).
 *  Sale de las librerías de src/lib/currencies.ts, sin tabla escrita a mano. */
export function suggestCurrency(timezone: string | null): string | null {
  if (!timezone) return null;
  return suggestCurrencyFor({ timezone });
}
