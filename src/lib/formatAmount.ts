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

function formatMoneyNumber(value: number, numberFormat: NumberFormat | null): string {
  return new Intl.NumberFormat(LOCALE[numberFormat ?? "es"], {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 6,
  }).format(value);
}

export function formatAmount(value: number, { numberFormat, valueType, currency }: FormatAmountOptions): string {
  const n = formatNumber(value, numberFormat);
  if (valueType === "percentage") return `${n}%`;
  if (valueType === "money") {
    // Un monto con decimales muestra al menos dos ("2.500,50"), no "2.500,5". Uno entero no suma decimales.
    const m = formatMoneyNumber(value, numberFormat);
    return currency ? `${currency} ${m}` : `${m} (sin moneda)`;
  }
  return n;
}

/** Ejemplo del formato de la startup para la ayuda persistente del campo. */
export function formatNumberExample(numberFormat: NumberFormat | null): string {
  return formatNumber(1234.56, numberFormat);
}

/**
 * Solo para corregir un valor que ya existe (update-record recibe un número). Lee el texto con el formato de
 * numeración de la startup: separador decimal propio y, opcionalmente, miles bien agrupados de a tres
 * ("2.700,25" en es, "2,700.25" en en). Sin formato configurado no adivina los miles: un punto queda ambiguo y
 * devuelve null. No se usa para cargas nuevas, donde el servidor es el único parser.
 */
export function toPlainNumber(text: string, numberFormat: NumberFormat | null): number | null {
  const t = text.trim();
  if (!t) return null;
  const decimal = numberFormat === "en" ? "." : ",";
  const thousands = numberFormat === "en" ? "," : ".";
  let integerPart = t;
  let fraction = "";
  const at = t.indexOf(decimal);
  if (at !== -1) {
    integerPart = t.slice(0, at);
    fraction = t.slice(at + 1);
  }
  if (fraction !== "" && !/^\d+$/.test(fraction)) return null;
  if (at !== -1 && fraction === "") return null;
  let digits: string;
  if (integerPart.includes(thousands)) {
    if (numberFormat === null) return null;
    const groups = integerPart.replace(/^-/, "").split(thousands);
    const wellGrouped = /^\d{1,3}$/.test(groups[0]) && groups.slice(1).every((g) => /^\d{3}$/.test(g));
    if (!wellGrouped) return null;
    digits = integerPart.split(thousands).join("");
  } else {
    if (!/^-?\d+$/.test(integerPart)) return null;
    digits = integerPart;
  }
  return Number(fraction ? `${digits}.${fraction}` : digits);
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

/** Unidad de dinero de una definición. "USD" es la unidad que traen las métricas de plantilla: dice que es un monto,
 * no en qué moneda está. La moneda la dice cada valor (o la definición en `currency`). */
export const isMoneyUnit = (unit: string | null): boolean => unit === "USD" || unit === "$";

/**
 * Valor de una métrica según su unidad ("USD", "%", "x", "meses" o ninguna) con el formato de la
 * startup. `compact` abrevia miles y millones para tarjetas y gráficos ("1,7M"); sin `compact` es el valor
 * completo para tablas ("18.000"). Los faltantes no pasan por acá: se dicen "Sin dato".
 *
 * `currency` solo se usa en montos y nunca se deduce de la unidad: un código ("USD", "ARS") se antepone
 * ("USD 1,7M"); null es un valor cargado sin moneda ("1,7M (sin moneda)"); undefined es que no se sabe, y
 * entonces va solo el número, sin "$" ni código (B8-02).
 */
export function formatMetricUnit(value: number, unit: string | null, numberFormat: NumberFormat | null, compact = false, currency?: string | null): string {
  if (isMoneyUnit(unit)) {
    const n = compact
      ? Math.abs(value) >= 1_000
        ? abbreviate(value, numberFormat)
        : formatNumber(value, numberFormat, 0)
      : new Intl.NumberFormat(LOCALE[numberFormat ?? "es"], { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }).format(value);
    if (currency === null) return `${n} (sin moneda)`;
    return currency ? `${currency} ${n}` : n;
  }
  if (unit === "%") return `${fixed(value, numberFormat, 1)}%`;
  if (unit === "x") return `${fixed(value, numberFormat, 2)}x`;
  if (unit === "meses") return `${fixed(value, numberFormat, 1)} meses`;
  if (compact && Math.abs(value) >= 1_000) return abbreviate(value, numberFormat);
  return formatNumber(value, numberFormat, 2);
}
