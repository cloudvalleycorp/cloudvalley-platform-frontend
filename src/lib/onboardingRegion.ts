// Valores sugeridos del onboarding. Son solo sugerencias: el formato de números
// nunca se guarda sin que la persona lo confirme, porque uno mal inferido cambia
// las cifras sin dar error ("1.234" se lee como 1234 o como 1,234).
import type { NumberFormat } from "@/lib/companySettings";
import { SUPPORTED_CURRENCIES } from "@/lib/financialData";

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

const ZONE_CURRENCY: [RegExp, string][] = [
  [/^America\/Argentina\//, "ARS"],
  [/^America\/Buenos_Aires$/, "ARS"],
  [/^America\/Montevideo$/, "UYU"],
  [/^America\/Santiago$/, "CLP"],
  [/^America\/(Sao_Paulo|Bahia|Fortaleza|Recife|Belem|Manaus|Cuiaba|Campo_Grande)$/, "BRL"],
  [/^America\/(Mexico_City|Monterrey|Merida|Cancun|Tijuana)$/, "MXN"],
  [/^America\/Bogota$/, "COP"],
  [/^America\/Lima$/, "PEN"],
  [/^America\/La_Paz$/, "BOB"],
  [/^America\/Asuncion$/, "PYG"],
  [/^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix)$/, "USD"],
  [/^America\/(Toronto|Vancouver)$/, "CAD"],
  [/^Europe\/(Madrid|Paris|Berlin|Rome|Lisbon|Amsterdam)$/, "EUR"],
  [/^Europe\/London$/, "GBP"],
];

/** Moneda sugerida solo si el huso apunta a un único país; si no, null (sin valor prefijado en silencio). */
export function suggestCurrency(timezone: string | null): string | null {
  if (!timezone) return null;
  const hit = ZONE_CURRENCY.find(([re]) => re.test(timezone));
  return hit && (SUPPORTED_CURRENCIES as readonly string[]).includes(hit[1]) ? hit[1] : null;
}
