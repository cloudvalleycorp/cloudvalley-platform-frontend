import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CalculatedMetricsGrid } from "@/components/metrics/CalculatedMetricsGrid";
import type { MetricDef } from "@/lib/metrics";

const evalState = vi.hoisted(() => ({
  values: {} as Record<string, Record<string, number | null>>,
  hasSourceData: undefined as Record<string, Record<string, boolean | null>> | undefined,
  error: false,
  errorStatus: null as number | null,
  loading: false,
  retry: vi.fn(),
}));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: () => ({ values: evalState.values, skipped: [], hasSourceData: evalState.hasSourceData ?? {}, loading: evalState.loading, error: evalState.error, errorStatus: evalState.errorStatus, retry: evalState.retry }),
}));
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  LineChart: () => null,
  Line: () => null,
}));

function def(p: Partial<MetricDef> & { id: string; name: string }): MetricDef {
  return {
    category: "revenue",
    metric_type: "input",
    input_key: null,
    value_type: "money",
    source: null,
    source_connection_id: null,
    formula_expression: null,
    query: null,
    unit: null,
    formula: null,
    description: null,
    why_it_matters: null,
    benchmark: null,
    order_index: 0,
    metric_class: "custom",
    standard_key: null,
    currency: null,
    source_role: null,
    ...p,
  };
}

const cac = def({ id: "m_cac", name: "CAC", input_key: "cac" });
const nuevos = def({ id: "m_nuevos", name: "Clientes nuevos", input_key: "clientes_nuevos", value_type: "count" });
const total = def({
  id: "ingresos_totales_calculados",
  name: "Ingresos totales calculados",
  metric_type: "calculated",
  formula_expression: "cac * clientes_nuevos",
  formula: "cac * clientes_nuevos",
  unit: "USD",
});

function renderGrid(currentInputs: Record<string, number>, onLoadInput = vi.fn()) {
  render(
    <CalculatedMetricsGrid
      metrics={[total]}
      currentInputs={currentInputs}
      prevInputs={{}}
      historyInputs={[]}
      inputDefs={[cac, nuevos]}
      calcDefs={[total]}
      companyId="c1"
      period={{ month: 10, year: 2026 }}
      onInfo={() => {}}
      onLoadInput={onLoadInput}
    />
  );
  return onLoadInput;
}

describe("CalculatedMetricsGrid: qué te falta cargar", () => {
  it("sin datos dice qué falta cargar y el botón lleva a la primera fila", () => {
    const onLoad = renderGrid({});
    expect(screen.getByText("Te falta cargar: CAC, Clientes nuevos")).toBeInTheDocument();
    expect(screen.queryByText(/Sin datos suficientes/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Cargar CAC/ }));
    expect(onLoad).toHaveBeenCalledWith(expect.objectContaining({ id: "m_cac" }));
  });

  it("con todos sus datos no muestra el aviso", () => {
    renderGrid({ cac: 100, clientes_nuevos: 3 });
    expect(screen.queryByText(/Te falta cargar/)).not.toBeInTheDocument();
    expect(screen.getByText("$300,00")).toBeInTheDocument();
  });

  it("la tarjeta no muestra identificadores internos", () => {
    renderGrid({});
    expect(document.body.textContent).not.toMatch(/ingresos_totales_calculados|clientes_nuevos/);
    expect(screen.getByText("CAC * Clientes nuevos")).toBeInTheDocument();
  });
});

describe("CalculatedMetricsGrid: valor repetido por falta de dato del mes (has_source_data)", () => {
  const mrr = def({ id: "mrr", name: "MRR", metric_type: "calculated", unit: "USD", query: { type: "metric_ref", metric_id: "m_cac" } });
  function renderMrr() {
    render(
      <CalculatedMetricsGrid
        metrics={[mrr]}
        currentInputs={{}}
        prevInputs={{}}
        historyInputs={[]}
        inputDefs={[cac]}
        calcDefs={[mrr]}
        companyId="c1"
        period={{ month: 10, year: 2026 }}
        onInfo={() => {}}
      />
    );
  }
  const LEGEND = /sin dato este mes: se muestra el último valor/i;
  afterEach(() => {
    evalState.values = {};
    evalState.hasSourceData = undefined;
  });

  it("false con valor: la tarjeta lo marca con la leyenda", () => {
    evalState.values = { mrr: { "2026-09": 500, "2026-10": 500 } };
    evalState.hasSourceData = { mrr: { "2026-09": true, "2026-10": false } };
    renderMrr();
    expect(screen.getByText(LEGEND)).toBeInTheDocument();
    expect(screen.getByText("$500,00")).toBeInTheDocument();
  });

  it("true, null o sin el campo: no marca nada", () => {
    evalState.values = { mrr: { "2026-09": 500, "2026-10": 500 } };
    for (const hs of [{ mrr: { "2026-10": true } }, { mrr: { "2026-10": null } }, undefined]) {
      evalState.hasSourceData = hs;
      const { unmount } = render(
        <CalculatedMetricsGrid metrics={[mrr]} currentInputs={{}} prevInputs={{}} historyInputs={[]} inputDefs={[cac]} calcDefs={[mrr]} companyId="c1" period={{ month: 10, year: 2026 }} onInfo={() => {}} />
      );
      expect(screen.queryByText(LEGEND)).toBeNull();
      unmount();
    }
  });

  it("false sin valor: sigue diciendo Sin dato, sin leyenda de repetido", () => {
    evalState.values = { mrr: { "2026-10": null } };
    evalState.hasSourceData = { mrr: { "2026-10": false } };
    renderMrr();
    expect(screen.queryByText(LEGEND)).toBeNull();
  });
});

describe("CalculatedMetricsGrid: fallo del cálculo en el servidor (AUD-354)", () => {
  const q = def({ id: "m_q", name: "Margen", metric_type: "calculated", query: { type: "metric_ref", metric_id: "m_cac" }, unit: "%" });
  function renderQuery() {
    render(
      <CalculatedMetricsGrid
        metrics={[q]} currentInputs={{}} prevInputs={{}} historyInputs={[]} inputDefs={[]} calcDefs={[q]}
        companyId="c1" period={{ month: 10, year: 2026 }} onInfo={() => {}}
      />
    );
  }
  afterEach(() => {
    evalState.error = false;
    evalState.errorStatus = null;
    evalState.loading = false;
    evalState.values = {};
    evalState.retry.mockClear();
  });

  it("500: avisa con Reintentar que relanza la consulta y no dice 'Sin dato'", () => {
    evalState.error = true;
    evalState.errorStatus = 500;
    renderQuery();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar algunas métricas calculadas.");
    expect(screen.queryByText("Sin dato en este período.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(evalState.retry).toHaveBeenCalledTimes(1);
  });

  it("403: avisa sin Reintentar y la tarjeta no dice 'Sin dato'", () => {
    evalState.error = true;
    evalState.errorStatus = 403;
    renderQuery();
    expect(screen.getByText(/no tiene permiso/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    expect(screen.queryByText("Sin dato en este período.")).not.toBeInTheDocument();
  });

  it("401: manda a login con el destino y no pinta el aviso", () => {
    const real = window.location;
    const assign = vi.fn();
    Object.defineProperty(window, "location", { configurable: true, value: { pathname: "/metrics", search: "", assign } });
    try {
      evalState.error = true;
      evalState.errorStatus = 401;
      renderQuery();
      expect(assign).toHaveBeenCalledWith("/login?next=%2Fmetrics");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: real });
    }
  });

  it("lectura exitosa sin valor: sí dice 'Sin dato en este período'", () => {
    renderQuery();
    expect(screen.getByText("Sin dato en este período.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("cargando: dice Calculando y no 'Sin dato'", () => {
    evalState.loading = true;
    renderQuery();
    expect(screen.getByText("Calculando…")).toBeInTheDocument();
    expect(screen.queryByText("Sin dato en este período.")).not.toBeInTheDocument();
  });
});
