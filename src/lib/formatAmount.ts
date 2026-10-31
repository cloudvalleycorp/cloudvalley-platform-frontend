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

export function formatNumber(value: number, numberFormat: NumberFormat | null, maxFractionDigits = 2): string {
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
