import type { FundRequiredMetricRow } from "@/lib/metricRequirements";

/** Requisitos que todavía piden una acción: sin vincular, y que aplican y ya rigen. */
export function pendingFundRequirements(rows: FundRequiredMetricRow[]): FundRequiredMetricRow[] {
  return rows.filter(
    (r) => !r.linked_own_metric_id && r.compliance_status !== "not_applicable" && r.compliance_status !== "not_required_then",
  );
}
