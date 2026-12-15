import { describe, expect, it } from "vitest";
import { collectDataHealthIssues } from "@/lib/dataHealthIssues";
import type { MetricDef } from "@/lib/metrics";
import type { GoogleAccount, SheetConnection } from "@/lib/sheetsIntegration";
import type { DataHealthIssue } from "@/lib/metricIntelligence";

// Interruptor de planillas apagado (valor real): los avisos que mandan a planillas no se arman.
const old = { connection_id: "c1", spreadsheet_name: "Hoja", sheet_name: "Datos", last_synced_at: "2020-01-01T00:00:00Z", last_sync_status: "error" } as unknown as SheetConnection;
const account = { account_id: "a1", google_account_email: "x@y.z", reconnect_required: true } as unknown as GoogleAccount;
const backend = { type: "low_confidence_mapping", connection_id: "c1", field_key: "f", column: "Col", confidence: { basis: "b" } } as unknown as DataHealthIssue;
const warning = { standard_key: "revenue", count: 2, metric_ids: ["a", "b"] };

describe("collectDataHealthIssues con planillas ocultas", () => {
  it("no avisa de cuentas, conexiones, filas rechazadas ni mapeos de planillas", () => {
    const issues = collectDataHealthIssues({
      accounts: [account],
      connections: [old],
      metrics: [],
      importLogs: [{ import_log_id: "l1", rows_rejected: 3, period: "2026-01", source_type: "sheet" }] as never,
      rawFields: [{ field_key: "f", value_type: "number", connection_id: "c1" }] as never,
      warnings: [],
      backendIssues: [backend],
    });
    expect(issues).toEqual([]);
    expect(issues.some((i) => i.targetPath?.includes("growth-tracker/sheets") || i.targetPath?.includes("tab=sources"))).toBe(false);
  });

  it("conserva el conflicto entre métricas, que no depende de planillas", () => {
    const issues = collectDataHealthIssues({
      accounts: [], connections: [], metrics: [] as MetricDef[], importLogs: [], rawFields: [], warnings: [warning] as never, backendIssues: [],
    });
    expect(issues.map((i) => i.category)).toEqual(["Conflicto de métrica"]);
  });
});
