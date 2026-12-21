import { MONTH_LABELS } from "@/lib/metricPeriod";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

type Period = { month: number; year: number };

type Props = {
  period: Period;
  onChange: (period: Period) => void;
  className?: string;
  /** Para asociar una etiqueta visible (htmlFor) al control. */
  id?: string;
  /**
   * Meses a ofrecer, valores AAAA-M (sin cero), en el orden en que se muestran. Sin esta prop la lista es siempre
   * "los últimos 12 meses desde hoy". Con ella, el mes en curso lleva "(en curso)" en su rótulo.
   */
  options?: string[];
  /** Opcional: asocia un texto de ayuda al control. Sin ella no cambia nada. */
  "aria-describedby"?: string;
};

// Shared by Metrics.tsx, ReportEditor.tsx, and InvestorCompany.tsx — always
// "last 12 months from today", regardless of which one is currently selected.
export function PeriodSelect({ period, onChange, className, id, options: given, "aria-describedby": describedBy }: Props) {
  const now = new Date();
  const currentMonthValue = `${now.getFullYear()}-${now.getMonth() + 1}`;
  const options = given
    ? given.map((value) => {
        const [y, m] = value.split("-").map(Number);
        return { value, label: `${MONTH_LABELS[m - 1]} ${y}${value === currentMonthValue ? " (en curso)" : ""}` };
      })
    : Array.from({ length: 12 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - i);
        return { value: `${d.getFullYear()}-${d.getMonth() + 1}`, label: `${MONTH_LABELS[d.getMonth()]} ${d.getFullYear()}` };
      });
  // Un reporte fijado a un mes más viejo que la ventana de 12 meses
  // igual tiene que mostrar ese mes, si no el select queda desfasado.
  const current = `${period.year}-${period.month}`;
  if (!options.some((o) => o.value === current)) {
    options.push({
      value: current,
      label: `${MONTH_LABELS[period.month - 1]} ${period.year}${given && current === currentMonthValue ? " (en curso)" : ""}`,
    });
  }
  return (
    <Select
      value={current}
      onValueChange={(value) => {
        const [y, m] = value.split("-").map(Number);
        onChange({ month: m, year: y });
      }}
    >
      <SelectTrigger id={id} className={cn("w-auto gap-2", className)} aria-label="Seleccionar período" aria-describedby={describedBy}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
