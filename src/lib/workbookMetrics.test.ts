import { afterEach, describe, expect, it, vi } from "vitest";
import { buildNewMetricBody, createInputMetric, CreateMetricError, defaultUnitFor, uniqueMetricId, validateNewMetric } from "@/lib/workbookMetrics";
import type { MetricDef } from "@/lib/metrics";

const existing = [{ id: "ingresos", order_index: 3 }, { id: "ingresos_2", order_index: 4 }] as unknown as MetricDef[];

afterEach(() => vi.restoreAllMocks());

describe("métrica nueva desde la planilla", () => {
  it("genera un id sin tildes y evita repetir uno existente", () => {
    expect(uniqueMetricId("Margen bruto %", new Set())).toBe("margen_bruto");
    expect(uniqueMetricId("Ingresos", new Set(["ingresos", "ingresos_2"]))).toBe("ingresos_3");
  });

  it("deriva la unidad del tipo de valor", () => {
    expect(defaultUnitFor("money")).toBe("USD");
    expect(defaultUnitFor("percentage")).toBe("%");
    expect(defaultUnitFor("count")).toBe("");
  });

  it("valida el nombre", () => {
    expect(validateNewMetric({ name: "  ", valueType: "money" })).toMatch(/nombre/);
    expect(validateNewMetric({ name: "x".repeat(81), valueType: "money" })).toMatch(/largo/);
    expect(validateNewMetric({ name: "Ingresos", valueType: "money" })).toBeNull();
  });

  it("arma el cuerpo de una métrica de carga manual", () => {
    const { id, body } = buildNewMetricBody("c1", { name: "Costos", valueType: "percentage" }, new Set(), 7);
    expect(id).toBe("costos");
    expect(body).toMatchObject({ company_id: "c1", metric_id: "costos", metric_type: "input", input_key: "costos", unit: "%", value_type: "percentage", display_order: 7 });
  });

  it("devuelve la métrica lista para usar sin recargar el catálogo", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const m = await createInputMetric("c1", { name: "Ingresos", valueType: "money" }, existing);
    expect(m.id).toBe("ingresos_3");
    expect(m.metric_type).toBe("input");
    expect(m.unit).toBe("USD");
  });

  it("explica el duplicado en vez de un error genérico", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          error: "duplicate_metric",
          message: "Ya existe una métrica que representa lo mismo.",
          existing_metric_id: "revenue",
          existing_name: "Revenue",
          pending_confirmation: true,
        }),
        { status: 409 }
      )
    );
    await expect(createInputMetric("c1", { name: "Revenue", valueType: "money" }, existing)).rejects.toMatchObject({
      status: 409,
      message: "Ya existe una métrica que representa lo mismo.",
      duplicate: { metricId: "revenue", name: "Revenue" },
    });
  });

  it("avisa quién puede crearla y si falla la red", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("{}", { status: 403 }));
    await expect(createInputMetric("c1", { name: "A", valueType: "count" }, [])).rejects.toBeInstanceOf(CreateMetricError);
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("offline"));
    await expect(createInputMetric("c1", { name: "A", valueType: "count" }, [])).rejects.toMatchObject({ status: 0 });
  });
});
