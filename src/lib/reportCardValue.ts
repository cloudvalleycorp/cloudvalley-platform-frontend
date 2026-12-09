import { formatNumber } from "@/lib/formatAmount";
import type { NumberFormat } from "@/lib/companySettings";

// Valor de una tarjeta del reporte en edición, con el formato de la startup: "$84.000", "4,2%" (ADR-0069).
// Sin abreviaturas (nada de "138.3k"): los números completos son el contrato.
export function formatCardValue(value: number, unit: string | null, numberFormat: NumberFormat | null, withoutCurrency = false): string {
  if ((unit === "USD" || unit === "$") && withoutCurrency) return `${formatNumber(Math.round(value), numberFormat)} (sin moneda)`;
  if (unit === "USD" || unit === "$") return `$${formatNumber(Math.round(value), numberFormat)}`;
  if (unit === "%") return `${formatNumber(value, numberFormat, 1)}%`;
  const n = formatNumber(value, numberFormat, 2);
  return unit ? `${n} ${unit}` : n;
}
