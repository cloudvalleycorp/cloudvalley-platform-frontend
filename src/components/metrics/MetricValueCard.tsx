import { memo, type ReactNode } from "react";
import { Info, ArrowUp, ArrowDown } from "lucide-react";
import iconStyles from "@/styles/icon.module.css";
import { LineChart, Line, ResponsiveContainer } from "recharts";
import { formatMetricUnit } from "@/lib/formatAmount";
import { formatCardValue, type MoneyStyle } from "@/lib/reportCardValue";
import { NOT_APPLICABLE_LABEL, NOT_APPLICABLE_SHORT } from "@/lib/metricApplicability";
import type { NumberFormat } from "@/lib/companySettings";
import { Skeleton } from "@/components/ds";
import { variationDelta } from "@/lib/variation";
import { CARRIED_LEGEND } from "@/lib/metricInputs";

type Props = {
  name: string;
  unit: string | null;
  // Shown under the name — CalculatedMetricsGrid passes the formula text,
  // ReportSectionView doesn't have an equivalent to show.
  subtitle?: string | null;
  // Slot for PrivacyToggle — only the founder-facing grid passes one.
  privacyToggle?: ReactNode;
  onInfo: () => void;
  current: number | null;
  missing: string[];
  // Custom missing-state copy (e.g. "Cargá X para ver esta métrica.") — falls
  // back to the generic message when omitted.
  missingMessage?: ReactNode;
  error?: string | null;
  change: number | null;
  sparkData: { v: number | null }[];
  // Formato de numeración de la startup; sin configurar se lee como es-AR.
  numberFormat?: NumberFormat | null;
  // true mientras se carga ese formato: la cifra y la variación esperan (ADR-0069).
  numberFormatLoading?: boolean;
  // true = el servidor dice que este período no tiene dato de origen: el valor es el último conocido, repetido.
  carried?: boolean;
  // true = el valor de dinero se cargó sin moneda: se dice "(sin moneda)" en vez de afirmar "$".
  withoutCurrency?: boolean;
  // true = el número del período no significa nada (ver metricApplicability): se dice "No aplica" y por qué.
  notApplicable?: boolean;
  // Cifra abreviada ("$1,7M"): solo en el resumen de Métricas. Reporte y Explorador muestran el valor completo.
  compact?: boolean;
  // Contra qué mes compara el cambio ("vs. noviembre", F.4). Sin él: "vs. mes anterior".
  changeLabel?: string | null;
  // Con valor y sin cambio que mostrar: por qué no hay comparación.
  noComparisonNote?: string | null;
  // "code": el dólar con su código delante ("USD 1.234.567"). Solo lo pide la ficha del fondo; sin él, "$1.234.567".
  moneyStyle?: MoneyStyle;
};

export const MetricValueCard = memo(function MetricValueCard({
  name,
  unit,
  subtitle,
  privacyToggle,
  onInfo,
  current,
  missing,
  missingMessage,
  error,
  change,
  sparkData,
  numberFormat = null,
  numberFormatLoading = false,
  carried = false,
  withoutCurrency = false,
  notApplicable = false,
  compact = false,
  changeLabel = null,
  noComparisonNote = null,
  moneyStyle = "symbol",
}: Props) {
  const vsLabel = changeLabel ?? "vs. mes anterior";
  const changeAbs = change == null ? null : Math.round(Math.abs(change) * 10) / 10;
  return (
    <div className="border border-border rounded-card bg-surface-card p-5">
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {privacyToggle}
            <h3 className="text-base font-medium text-text-secondary">{name}</h3>
          </div>
          {/* Sin /70: la opacidad bajaba el contraste real a ~2.88:1
              (calculado) — muted-foreground sin opacidad ya da 5.2:1. */}
          {subtitle && <p className="text-xs text-text-secondary mt-1">{subtitle}</p>}
        </div>
        <button
          onClick={onInfo}
          // Sin -mr: un margen negativo a la derecha empujaba el botón 6px fuera de
          // la tarjeta (desborde real medido a 375px). -ml/-my agranda el área de
          // toque sin esa fuga.
          className="hit-target shrink-0 p-2 -ml-2 -my-2 text-text-secondary hover:text-text"
          aria-label={`Info sobre ${name}`}
        >
          <Info className={iconStyles.icon} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4" aria-live="polite">
        {error ? (
          <div className="border border-dashed border-danger-border rounded-btn p-3 mt-1">
            <p className="text-xs text-danger">{error}</p>
          </div>
        ) : missing.length > 0 ? (
          <div className="border border-dashed border-border rounded-btn p-3 mt-1">
            <div className="text-xs text-text-secondary">{missingMessage ?? "Métrica no disponible."}</div>
          </div>
        ) : numberFormatLoading && current != null ? (
          // Sin label: el anuncio lo hace la grilla (SkeletonGroup), uno por bloque, y aquí ya hay un aria-live (no se anida
          // un role="status"). La variación ocupa su línea (mt-1 y --text-xs) para que la tarjeta no salte al llegar el dato.
          <>
            <Skeleton variant="value" size="md" />
            {change != null && (
              <div className="mt-1">
                <Skeleton size="xs" width="md" />
              </div>
            )}
          </>
        ) : (
          <>
            <div className={carried && current != null ? "font-display text-display-md font-normal leading-tight tracking-heading tabular-nums break-words text-text-secondary" : "font-display text-display-md font-normal leading-tight tracking-heading tabular-nums break-words text-text"}>
              {notApplicable ? (
                <span className="font-sans text-md font-medium text-text-secondary">{NOT_APPLICABLE_LABEL}</span>
              ) : current == null ? (
                <span className="font-sans text-md font-medium text-text-secondary">Sin dato</span>
              ) : compact ? (
                formatMetricUnit(current, unit, numberFormat, true, withoutCurrency)
              ) : (
                formatCardValue(current, unit, numberFormat, withoutCurrency, moneyStyle)
              )}
            </div>
            {notApplicable && <p className="text-xs text-text-secondary mt-1">{NOT_APPLICABLE_SHORT}</p>}
            {carried && current != null && <p className="text-xs text-text-secondary mt-1">{CARRIED_LEGEND}</p>}
            {change == null && current != null && !notApplicable && noComparisonNote && (
              <p className="text-xs text-text-secondary mt-1">{noComparisonNote}</p>
            )}
            {change != null && changeAbs === 0 && (
              <div className="text-xs text-text-secondary mt-1">{variationDelta(0, vsLabel).text}</div>
            )}
            {change != null && changeAbs !== 0 && (
              <div className="text-xs text-text-secondary mt-1 flex items-center gap-1">
                {change >= 0 ? (
                  <ArrowUp className={iconStyles.icon} aria-hidden="true" />
                ) : (
                  <ArrowDown className={iconStyles.icon} aria-hidden="true" />
                )}
                {variationDelta(change, vsLabel, numberFormat).text}
              </div>
            )}
          </>
        )}
      </div>

      {!error && missing.length === 0 && (
        <div className="mt-4">
          <div style={{ height: "var(--chart-h-spark)" }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sparkData}>
                <Line type="monotone" dataKey="v" stroke="var(--chart-1)" strokeWidth="var(--chart-stroke-spark)" dot={false} connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
});
