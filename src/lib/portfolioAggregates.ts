import type { PortfolioAggregateEntry, PortfolioDashboardRow } from "@/lib/metricRequirements";

// ADR-0059: con el filtro por batch, las cifras del fondo se recalculan en el cliente desde las filas del dashboard,
// limitadas a las startups visibles. Misma regla que el servidor: un dato faltante (null, ausente u oculto por la startup)
// no suma ni cuenta; nunca se toma como cero.
export function aggregateRowsForCompanies(
  rows: PortfolioDashboardRow[],
  requirementId: string,
  period: string,
  companyIds: ReadonlySet<string>
): PortfolioAggregateEntry | undefined {
  let sum = 0;
  let count = 0;
  for (const row of rows) {
    if (row.requirement_id !== requirementId || !companyIds.has(row.company_id)) continue;
    if (row.compliance_status?.[period] === "hidden") continue;
    const value = row.values?.[period];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    sum += value;
    count += 1;
  }
  if (count === 0) return undefined;
  return { sum, count_with_data: count, avg: sum / count };
}
