import { memo, type ReactNode } from "react";
import { Info, ArrowUp, ArrowDown } from "lucide-react";
import { LineChart, Line, ResponsiveContainer } from "recharts";
import { formatMetricUnit, formatNumber } from "@/lib/formatAmount";
import type { NumberFormat } from "@/lib/companySettings";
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
  // true = el servidor dice que este período no tiene dato de origen: el valor es el último conocido, repetido.
  carried?: boolean;
  // true = el valor de dinero se cargó sin moneda: se dice "(sin moneda)" en vez de afirmar "$".
  withoutCurrency?: boolean;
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
  carried = false,
  withoutCurrency = false,
}: Props) {
  const changeAbs = change == null ? null : Math.round(Math.abs(change) * 10) / 10;
  return (
    <div className="border border-border rounded-lg bg-card p-5">
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {privacyToggle}
            <h3 className="text-sm font-medium text-muted-foreground">{name}</h3>
          </div>
          {/* Sin /70: la opacidad bajaba el contraste real a ~2.88:1
              (calculado) — muted-foreground sin opacidad ya da 5.2:1. */}
          {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
        </div>
        <button
          onClick={onInfo}
          // Sin -mr: un margen negativo a la derecha empujaba el botón 6px fuera de
          // la tarjeta (desborde real medido a 375px). -ml/-my agranda el área de
          // toque sin esa fuga.
          className="shrink-0 p-1.5 -ml-1.5 -my-1.5 text-muted-foreground hover:text-foreground"
          aria-label={`Info sobre ${name}`}
        >
          <Info size={14} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4" aria-live="polite">
        {error ? (
          <div className="border border-dashed border-destructive/40 rounded-md p-3 mt-1">
            <p className="text-xs text-destructive-dark">{error}</p>
          </div>
        ) : missing.length > 0 ? (
          <div className="border border-dashed border-border rounded-md p-3 mt-1">
            <div className="text-xs text-muted-foreground">{missingMessage ?? "Métrica no disponible."}</div>
          </div>
        ) : (
          <>
            <div className={carried && current != null ? "text-3xl font-medium tracking-tight italic text-muted-foreground" : "text-3xl font-medium tracking-tight"}>
              {current == null ? "Sin dato" : formatMetricUnit(current, unit, numberFormat, true, withoutCurrency)}
            </div>
            {carried && current != null && <p className="text-xs text-muted-foreground mt-1">{CARRIED_LEGEND}</p>}
            {change != null && changeAbs === 0 && (
              <div className="text-xs text-muted-foreground mt-1">Sin cambios vs mes anterior</div>
            )}
            {change != null && changeAbs !== 0 && (
              <div className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                {change >= 0 ? (
                  <ArrowUp size={12} strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <ArrowDown size={12} strokeWidth={1.5} aria-hidden="true" />
                )}
                {formatNumber(changeAbs as number, numberFormat, 1)}% vs mes anterior
              </div>
            )}
          </>
        )}
      </div>

      {!error && missing.length === 0 && (
        <div className="mt-4 h-10">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={sparkData}>
              <Line type="monotone" dataKey="v" stroke="hsl(var(--foreground))" strokeWidth={1} dot={false} connectNulls={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
});
