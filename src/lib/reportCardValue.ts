import { formatFixedDecimals, formatNumber, formatPercentOneDecimal } from "@/lib/formatAmount";
import type { NumberFormat } from "@/lib/companySettings";

// Valor de una tarjeta del reporte en edición, con el formato de la startup: "$84.000", "4,2%" (ADR-0069).
// Sin abreviaturas (nada de "138.3k"): los números completos son el contrato.
export function formatCardValue(value: number, unit: string | null, numberFormat: NumberFormat | null, withoutCurrency = false): string {
  if ((unit === "USD" || unit === "$") && withoutCurrency) return `${formatNumber(Math.round(value), numberFormat)} (sin moneda)`;
  if (unit === "USD" || unit === "$") return `$${formatNumber(Math.round(value), numberFormat)}`;
  // Un decimal fijo, igual que la leyenda y la vista (formatMetricUnit): "15,0%", "35,0 meses".
  // Se redondea a 0,1 antes: -0,04 es "0,0%", no "-0,0%".
  if (unit === "%") return formatPercentOneDecimal(Math.round(value * 10) / 10 + 0, numberFormat);
  if (unit === "meses") return `${formatFixedDecimals(Math.round(value * 10) / 10 + 0, numberFormat, 1)} meses`;
  const n = formatNumber(value, numberFormat, 2);
  return unit ? `${n} ${unit}` : n;
}
