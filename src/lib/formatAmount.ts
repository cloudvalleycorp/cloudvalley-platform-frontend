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

/** Antepone "$" a una cifra ya formateada con el signo delante del símbolo: "-$30k", no "$-30k". */
export function withDollar(n: string): string {
  return n.startsWith("-") ? `-$${n.slice(1)}` : `$${n}`;
}

/** Unidad de un monto: "USD", "$", un código ISO o "(sin moneda)". */
export function isMoneyUnit(unit: string | null | undefined): boolean {
  return !!unit && (unit === "$" || unit === "(sin moneda)" || /^[A-Z]{3}$/.test(unit));
}

// Redondea antes de formatear: -0,04 con un decimal es "0,0", no "-0,0".
function rounded(value: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f + 0;
}

/**
 * Regla única de decimales para mostrar el valor de una métrica, igual en el Explorador, el reporte, la vista previa y
 * el PDF. Dinero: desde 1.000 sin decimales; por debajo siempre 2 fijos, también en un valor entero (FND-17: un mes no puede salir "466" y el siguiente "468,29"). Porcentaje y meses: 1. Ratio (x): 2. Resto: hasta 2.
 * Devuelve solo el número: el símbolo o la unidad lo pone quien muestra. El dato guardado no cambia.
 */
export function formatMetricNumber(value: number, unit: string | null, numberFormat: NumberFormat | null): string {
  if (isMoneyUnit(unit)) {
    const digits = Math.abs(value) >= 1_000 ? 0 : 2;
    return fixed(rounded(value, digits), numberFormat, digits);
  }
  if (unit === "%" || unit === "meses") return fixed(rounded(value, 1), numberFormat, 1);
  if (unit === "x") return fixed(rounded(value, 2), numberFormat, 2);
  return formatNumber(value, numberFormat, 2);
}

export type ValueAxis = { domain: [number, number]; ticks: number[]; format: (value: number) => string };

// El paso "redondo" (1, 2, 2,5, 5 por potencia de diez) que no pide más decimales que los de minStep.
function niceStep(raw: number, minStep: number): number {
  const target = Math.max(raw, minStep);
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const fits = (step: number) => Math.abs(step / minStep - Math.round(step / minStep)) < 1e-6;
  const factor = [1, 2, 2.5, 5].find((f) => target / magnitude <= f + 1e-9 && fits(f * magnitude)) ?? 10;
  return factor * magnitude;
}

/**
 * Eje de valores de un gráfico. Decide marcas y rótulos juntos, para que dentro de un eje no haya dos rótulos iguales y
 * todos lleven los mismos decimales y la misma abreviatura (una serie plana o de rango muy chico abre el rango en vez
 * de repetir la cifra). Completo hasta 9.999; desde 10.000 abreviado, con hasta 3 decimales.
 * `percentChange`: eje de % de cambio, un decimal fijo y "+" en los positivos (ADR-0069).
 */
export function buildValueAxis(
  values: (number | null | undefined)[],
  unit: string | null,
  numberFormat: NumberFormat | null,
  { includeZero = false, percentChange = false }: { includeZero?: boolean; percentChange?: boolean } = {},
): ValueAxis {
  const data = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (includeZero || data.length === 0) data.push(0);
  let lo = data.reduce((a, b) => Math.min(a, b));
  let hi = data.reduce((a, b) => Math.max(a, b));
  if (lo === hi) {
    if (lo === 0) [lo, hi] = percentChange ? [-2, 2] : [0, 4];
    else [lo, hi] = [lo - Math.abs(lo) * 0.1, hi + Math.abs(hi) * 0.1];
  }

  const peak = Math.max(Math.abs(lo), Math.abs(hi));
  const tier = !percentChange && peak >= 10_000 ? SCALE_TIERS.find((t) => peak >= t.divisor) : undefined;
  const divisor = tier?.divisor ?? 1;
  const wholeData = data.every(Number.isInteger);
  const minStep = percentChange ? 0.1 : tier ? divisor / 1_000 : wholeData ? 1 : isMoneyUnit(unit) ? 0.01 : 0.0001;
  const step = niceStep((hi - lo) / 4, minStep);
  const first = Math.floor(lo / step + 1e-9);
  const last = Math.max(Math.ceil(hi / step - 1e-9), first + 1);
  const ticks = Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(15)));

  let decimals = percentChange ? 1 : 0;
  while (decimals < 6 && Math.abs((step / divisor) * 10 ** decimals - Math.round((step / divisor) * 10 ** decimals)) > 1e-6) decimals++;

  const format = (value: number): string => {
    const scaled = rounded(value / divisor, decimals);
    const sign = scaled < 0 ? "-" : "";
    // Un cero no lleva decimales ni sufijo: "$0", no "$0,0M".
    const abs = scaled === 0 && !percentChange ? "0" : `${fixed(Math.abs(scaled), numberFormat, decimals)}${tier?.suffix ?? ""}`;
    const n = `${sign}${abs}`;
    if (percentChange) return `${value > 0 ? "+" : ""}${n}%`;
    if (unit === "USD" || unit === "$") return `${sign}$${abs}`;
    if (unit === "%") return `${n}%`;
    if (unit === "x") return `${n}x`;
    if (unit === "meses") return `${n} meses`;
    return n;
  };
  return { domain: [ticks[0], ticks[ticks.length - 1]], ticks, format };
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
      return `${formatNumber(value / up.divisor, numberFormat, 1)}${up.suffix}`;
    }
    return `${formatNumber(value / divisor, numberFormat, 1)}${suffix}`;
  }
  return formatNumber(value, numberFormat, 0);
}

/**
 * Valor de una métrica según su unidad ("USD", "%", "x", "meses" o ninguna) con el formato de la
 * startup. `compact` abrevia miles y millones para tarjetas ("$1,7M") y no rellena decimales en cero
 * ("$31k", "35%"); sin `compact` es el valor completo para tablas ("USD 12.500"). Los faltantes no pasan por acá: se dicen "Sin dato".
 */
export function formatMetricUnit(value: number, unit: string | null, numberFormat: NumberFormat | null, compact = false, withoutCurrency = false): string {
  if (unit === "USD" && withoutCurrency) {
    // El valor se cargó sin moneda: no se afirma "$" ni USD.
    const n = compact && Math.abs(value) >= 1_000 ? abbreviate(value, numberFormat) : formatMetricNumber(value, unit, numberFormat);
    return `${n} (sin moneda)`;
  }
  if (unit === "USD") {
    // Compacto: abreviado desde 1.000 ("$31k"); por debajo, 2 decimales fijos como el resto de la serie.
    if (compact) return withDollar(Math.abs(value) >= 1_000 ? abbreviate(value, numberFormat) : fixed(rounded(value, 2), numberFormat, 2));
    return `USD ${formatMetricNumber(value, unit, numberFormat)}`;
  }
  // En una tarjeta no se rellena con ceros ("35%", no "35,0%"); la precisión es la misma.
  const short = (digits: number) =>
    compact ? formatNumber(rounded(value, digits), numberFormat, digits) : formatMetricNumber(value, unit, numberFormat);
  if (unit === "%") return `${short(1)}%`;
  if (unit === "x") return `${short(2)}x`;
  if (unit === "meses") return `${short(1)} meses`;
  if (compact && Math.abs(value) >= 1_000) return abbreviate(value, numberFormat);
  return formatNumber(value, numberFormat, 2);
}
