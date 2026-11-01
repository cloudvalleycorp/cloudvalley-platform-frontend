// Único formateador de números y montos con el formato de numeración de la startup
// (settings.number_format: "es" = 1.234,56, "en" = 1,234.56). Sin formato configurado se lee
// como "es" (el formato de la plataforma) y la interfaz avisa con un enlace a Settings.
// Un faltante no pasa por acá: se dice "Sin dato" donde se muestra, nunca como 0.
import type { NumberFormat } from "@/lib/companySettings";

const LOCALE: Record<NumberFormat, string> = { es: "de-DE", en: "en-US" };

export type FormatAmountOptions = {
  numberFormat: NumberFormat | null;
  valueType?: string | null;
  /** Código ISO del valor. Solo se usa si valueType es "money". */
  currency?: string | null;
};

export function formatNumber(value: number, numberFormat: NumberFormat | null, maxFractionDigits = 6): string {
  return new Intl.NumberFormat(LOCALE[numberFormat ?? "es"], { maximumFractionDigits: maxFractionDigits }).format(value);
}

export function formatAmount(value: number, { numberFormat, valueType, currency }: FormatAmountOptions): string {
  const n = formatNumber(value, numberFormat);
  if (valueType === "percentage") return `${n}%`;
  if (valueType === "money") return currency ? `${currency} ${n}` : `${n} (sin moneda)`;
  return n;
}

/** Ejemplo del formato de la startup para la ayuda persistente del campo. */
export function formatNumberExample(numberFormat: NumberFormat | null): string {
  return formatNumber(1234.56, numberFormat);
}

/**
 * Solo para corregir un valor que ya existe (update-record recibe un número): acepta un número sin
 * separadores de miles, con el separador decimal de la startup. No se usa para cargas nuevas, donde
 * el servidor es el único parser. Devuelve null si el texto no se puede leer sin ambigüedad.
 */
export function toPlainNumber(text: string, numberFormat: NumberFormat | null): number | null {
  const t = text.trim();
  if (!t) return null;
  const decimal = numberFormat === "en" ? "." : ",";
  const thousands = numberFormat === "en" ? "," : ".";
  if (t.includes(thousands)) return null;
  const normalized = decimal === "," ? t.replace(",", ".") : t;
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  return Number(normalized);
}

const SCALE_TIERS = [
  { divisor: 1_000_000_000_000, suffix: "T" },
  { divisor: 1_000_000_000, suffix: "B" },
  { divisor: 1_000_000, suffix: "M" },
  { divisor: 1_000, suffix: "k" },
] as const;

function fixed(value: number, numberFormat: NumberFormat | null, digits: number): string {
  return new Intl.NumberFormat(LOCALE[numberFormat ?? "es"], { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

function abbreviate(value: number, numberFormat: NumberFormat | null): string {
  for (let i = 0; i < SCALE_TIERS.length; i++) {
    const { divisor, suffix } = SCALE_TIERS[i];
    if (Math.abs(value) < divisor) continue;
    if (Math.abs(value / divisor) >= 999.95 && i > 0) {
      const up = SCALE_TIERS[i - 1];
      return `${fixed(value / up.divisor, numberFormat, 1)}${up.suffix}`;
    }
    return `${fixed(value / divisor, numberFormat, 1)}${suffix}`;
  }
  return formatNumber(value, numberFormat, 0);
}

/**
 * Valor de una métrica según su unidad ("USD", "%", "x", "meses" o ninguna) con el formato de la
 * startup. `compact` abrevia miles y millones para tarjetas ("$1,7M"); sin `compact` es el valor
 * completo para tablas ("USD 12.500"). Los faltantes no pasan por acá: se dicen "Sin dato".
 */
export function formatMetricUnit(value: number, unit: string | null, numberFormat: NumberFormat | null, compact = false): string {
  if (unit === "USD") {
    if (compact) return `$${Math.abs(value) >= 1_000 ? abbreviate(value, numberFormat) : formatNumber(value, numberFormat, 0)}`;
    return `USD ${formatNumber(value, numberFormat, 2)}`;
  }
  if (unit === "%") return `${fixed(value, numberFormat, 1)}%`;
  if (unit === "x") return `${fixed(value, numberFormat, 2)}x`;
  if (unit === "meses") return `${fixed(value, numberFormat, 1)} meses`;
  if (compact && Math.abs(value) >= 1_000) return abbreviate(value, numberFormat);
  return formatNumber(value, numberFormat, 2);
}
