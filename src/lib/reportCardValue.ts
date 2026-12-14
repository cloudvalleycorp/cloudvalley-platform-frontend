import { formatMetricNumber, isMoneyUnit, withDollar } from "@/lib/formatAmount";
import type { NumberFormat } from "@/lib/companySettings";

// Valor completo de una métrica en el reporte (edición y vista previa), con el formato de la startup: "$84.000",
// "4,2%" (ADR-0069). El PDF usa la misma regla de decimales (formatMetricNumber). Sin abreviaturas (nada de "138,3k"):
// los números completos son el contrato.
export function formatCardValue(value: number, unit: string | null, numberFormat: NumberFormat | null, withoutCurrency = false): string {
  const n = formatMetricNumber(value, unit, numberFormat);
  if (withoutCurrency && isMoneyUnit(unit)) return `${n} (sin moneda)`;
  if (unit === "USD" || unit === "$") return withDollar(n);
  if (unit === "%") return `${n}%`;
  if (unit === "x") return `${n}x`;
  if (unit && /^[A-Z]{3}$/.test(unit)) return `${unit} ${n}`;
  return unit ? `${n} ${unit}` : n;
}
