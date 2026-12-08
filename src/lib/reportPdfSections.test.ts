import { describe, expect, it } from "vitest";
import { reportUsesRawFields } from "@/lib/reportPdfSections";
import type { ReportSection } from "@/lib/financialReports";
import type { MetricDef } from "@/lib/metrics";

const def = (id: string, formula: string | null): MetricDef => ({ id, name: id, metric_type: "calculated", formula_expression: formula }) as unknown as MetricDef;
const section = (...ids: string[]): ReportSection[] => [{ title: "S", subtitle: null, blocks: ids.map((metric_id) => ({ metric_id })) } as unknown as ReportSection];

describe("reportUsesRawFields", () => {
  const raw = def("ventas", 'FIELDSUM("importe")');
  const plain = def("margen", "a / b");
  const viaRaw = def("ratio", "ventas / 2");
  const all = { ventas: raw, margen: plain, ratio: viaRaw };
  const calc = [raw, plain, viaRaw];

  it("una métrica con FIELDSUM usa campos crudos", () => {
    expect(reportUsesRawFields(section("ventas"), all, calc)).toBe(true);
  });
  it("una métrica sin FIELD* no los usa", () => {
    expect(reportUsesRawFields(section("margen"), all, calc)).toBe(false);
  });
  it("una métrica que depende de otra calculada con campos crudos también los usa", () => {
    expect(reportUsesRawFields(section("ratio"), all, calc)).toBe(true);
  });
  it("una métrica que no está en el reporte no cuenta", () => {
    expect(reportUsesRawFields(section("margen"), all, calc)).toBe(false);
  });
  it("una referencia circular no cuelga", () => {
    const a = def("a", "b + 1");
    const b = def("b", "a + 1");
    expect(reportUsesRawFields(section("a"), { a, b }, [a, b])).toBe(false);
  });
});
