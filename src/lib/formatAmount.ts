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

/** Número con exactamente `digits` decimales y el formato de la startup ("35,0", "0,14"). Sin abreviar. */
export function formatFixedDecimals(value: number, numberFormat: NumberFormat | null, digits: number): string {
  return fixed(value, numberFormat, digits);
}

/** Porcentaje con un decimal fijo y el formato de la startup ("13,5%", "0,0%"). Sin signo propio. */
export function formatPercentOneDecimal(value: number, numberFormat: NumberFormat | null): string {
  return `${fixed(value, numberFormat, 1)}%`;
}

/**
 * % de cambio de los gráficos (ADR-0069): un decimal fijo para que los ejes alineen decimales, "+" solo si es mayor
 * que cero y "0,0%" en cero. Se redondea a 0,1 antes de decidir el signo: -0,04 es "0,0%", no "-0,0%".
 */
export function formatSignedChangePercent(value: number, numberFormat: NumberFormat | null): string {
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return formatPercentOneDecimal(0, numberFormat);
  return `${rounded > 0 ? "+" : ""}${formatPercentOneDecimal(rounded, numberFormat)}`;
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
export function formatMetricUnit(value: number, unit: string | null, numberFormat: NumberFormat | null, compact = false, withoutCurrency = false): string {
  if (unit === "USD" && withoutCurrency) {
    // El valor se cargó sin moneda: no se afirma "$" ni USD.
    const n = compact && Math.abs(value) >= 1_000 ? abbreviate(value, numberFormat) : formatMoneyNumber(value, numberFormat);
    return `${n} (sin moneda)`;
  }
  if (unit === "USD") {
    if (compact) return `$${Math.abs(value) >= 1_000 ? abbreviate(value, numberFormat) : formatNumber(value, numberFormat, 0)}`;
    return `USD ${new Intl.NumberFormat(LOCALE[numberFormat ?? "es"], { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }).format(value)}`;
  }
  if (unit === "%") return `${fixed(value, numberFormat, 1)}%`;
  if (unit === "x") return `${fixed(value, numberFormat, 2)}x`;
  if (unit === "meses") return `${fixed(value, numberFormat, 1)} meses`;
  if (compact && Math.abs(value) >= 1_000) return abbreviate(value, numberFormat);
  return formatNumber(value, numberFormat, 2);
}
