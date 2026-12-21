import { Link } from "react-router-dom";
import { Button, Card } from "@/components/ds";
import { pendingFundRequirements } from "@/lib/fundRequirements";
import type { FundRequiredMetricRow } from "@/lib/metricRequirements";

/**
 * Avisa en el Dashboard de la startup cuántas métricas que pide el fondo todavía no ve (D214b).
 * Sin pendientes no se muestra: nunca se escribe un cero. Un fallo de carga deja `rows` vacío y tampoco se muestra.
 * Un solo botón secundario. En solo lectura el enlace sigue activo (ver /metrics es una lectura) y el aviso
 * de solo lectura ya lo da el Dashboard: la tarjeta no lo repite.
 */
export function FundRequirementsCard({ rows = [] }: { rows?: FundRequiredMetricRow[] }) {
  const pending = pendingFundRequirements(rows);
  if (pending.length === 0) return null;

  // Los fondos se cuentan sobre lo pendiente: un fondo con todo vinculado no pide nada.
  const funds = new Set(pending.map((r) => r.source_fund_id || r.source_fund_name));
  const several = funds.size > 1;
  const n = pending.length;
  const noun = n === 1 ? "1 métrica" : `${n} métricas`;
  const fundName = pending.find((r) => r.source_fund_name)?.source_fund_name || "Tu fondo";
  const text = several
    ? `Tus fondos te piden ${noun} que todavía no ven.`
    : `${fundName} te pide ${noun} que todavía no ve.`;

  return (
    <Card title="Métricas que piden tus fondos" aria-label="Métricas que piden tus fondos">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <p className="text-base text-text">{text}</p>
          <p className="text-base text-text-secondary">Puedes vincular una métrica tuya o marcar que no aplica.</p>
        </div>
        <Button asChild variant="secondary" size="sm">
          <Link to="/metrics">Revisar requisitos</Link>
        </Button>
      </div>
    </Card>
  );
}
