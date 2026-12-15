import { describe, expect, it, vi } from "vitest";
import { collectDataHealthIssues } from "@/lib/dataHealthIssues";
import type { MetricDef } from "@/lib/metrics";
import type { SheetConnection } from "@/lib/sheetsIntegration";

// Estas pruebas describen la interfaz con planillas: el interruptor va encendido (apagado lo cubren los *.sheetsHidden).
vi.mock("@/lib/features", async (orig) => ({ ...(await orig<typeof import("@/lib/features")>()), SHEETS_VISIBLE: true }));
const calc = {
  id: "m1",
  name: "Margen",
  category: "Finanzas",
  metric_type: "calculated",
  input_key: null,
  value_type: null,
  source: null,
  source_connection_id: null,
  formula_expression: null,
  query: { type: "arithmetic", op: "divide", left: { type: "metric", metric_id: "a" }, right: { type: "metric", metric_id: "b" } },
} as unknown as MetricDef;

const conn = { connection_id: "c1", spreadsheet_name: "Hoja", sheet_name: "Datos", last_synced_at: new Date().toISOString(), last_sync_status: "success" } as unknown as SheetConnection;

const base = { accounts: [], metrics: [calc], importLogs: [], rawFields: [], warnings: [], backendIssues: [] };

describe("collectDataHealthIssues: métricas sin fuente", () => {
  it("sin conexiones de planilla no avisa que la métrica no está conectada", () => {
    const issues = collectDataHealthIssues({ ...base, connections: [] });
    expect(issues.some((i) => /no está conectada/.test(i.title))).toBe(false);
    expect(issues.some((i) => /ningún campo mapeado/.test(i.description))).toBe(false);
  });
  it("con una conexión de planilla sí lo avisa", () => {
    const issues = collectDataHealthIssues({ ...base, connections: [conn] });
    expect(issues.some((i) => /no está conectada/.test(i.title))).toBe(true);
  });
});
