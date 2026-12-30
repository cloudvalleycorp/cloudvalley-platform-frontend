import { describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AnnualGrid } from "@/components/metrics/AnnualGrid";
import type { MetricDef } from "@/lib/metrics";

const evalState = vi.hoisted(() => ({ loading: false, error: false, retry: vi.fn(), hasSourceData: undefined as Record<string, Record<string, boolean | null>> | undefined }));
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: () => ({
    values: evalState.loading
      ? {}
      : {
          mrr: { "2026-01": 155000, "2026-02": 155000, "2026-03": 155000 },
          margen: { "2026-01": 72, "2026-02": 72 },
          varcac: { "2026-02": 12500, "2026-05": 12500 },
        },
    skipped: [],
    hasSourceData: evalState.hasSourceData ?? {},
    loading: evalState.loading,
    error: evalState.error,
    retry: evalState.retry,
  }),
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

const revenue = def({ id: "m_rev", name: "Revenue", input_key: "revenue", currency: "USD" });
const cac = def({ id: "m_cac", name: "CAC", input_key: "cac", currency: "USD" });
const mrr = def({
  id: "mrr",
  name: "MRR",
  metric_type: "calculated",
  unit: "USD",
  query: { type: "metric_ref", metric_id: "m_rev" },
});
const varcac = def({
  id: "varcac",
  name: "CAC anterior",
  metric_type: "calculated",
  unit: "USD",
  query: { type: "metric_ref", metric_id: "m_cac", period_offset: -1 },
});
const margen = def({ id: "margen", name: "Margen", metric_type: "calculated", unit: "%", query: { type: "metric_ref", metric_id: "m_cac" } });

type GridExtra = { onSaveBatch?: (c: { metricId: string; year: number; month: number; value: number | null }[]) => Promise<{ metricId: string; month: number }[]>;  currencies?: Record<string, Record<string, string | null>>; valuesByCurrency?: Record<string, Record<string, Record<string, number>>>; entries?: Record<string, Record<string, number>>; inputs?: MetricDef[]; recordsFailed?: boolean; onRetryRecords?: () => void };
function renderGrid(loading = false, extra: GridExtra = {}) {
  evalState.loading = loading;
  render(
    <MemoryRouter>
      <AnnualGrid
        year={2026}
        onYearChange={() => {}}
        inputDefs={extra.inputs ?? [revenue, cac]}
        calcDefs={[mrr, margen, varcac]}
        allInputDefs={extra.inputs ?? [revenue, cac]}
        allCalcDefs={[mrr, margen, varcac]}
        entries={extra.entries ?? { m_rev: { "2026-1": 155000, "2026-2": 155000 }, m_cac: { "2026-1": 12500, "2026-2": 12500, "2026-3": 12500 } }}
        currencies={extra.currencies}
        valuesByCurrency={extra.valuesByCurrency}
        onSaveBatch={extra.onSaveBatch ?? (async () => [])}
        privacy={{}}
        onInfo={() => {}}
        companyId="c1"
        numberFormat="es"
        recordsFailed={extra.recordsFailed}
        onRetryRecords={extra.onRetryRecords}
      />
    </MemoryRouter>
  );
}

describe("AnnualGrid: un solo formato y valores arrastrados", () => {
  it("las celdas llevan solo el número con el formateador único y la moneda va una vez por fila", () => {
    renderGrid();
    expect(screen.getAllByText("12.500").length).toBeGreaterThan(0);
    expect(screen.getAllByText("155.000").length).toBeGreaterThan(0);
    expect(screen.getAllByText("72,0%").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/155\.0k|72\.0%|\$12\.500/);
    // Ninguna celda repite el código de moneda; las filas lo dicen junto al nombre.
    for (const cell of document.querySelectorAll("tbody td:not(:first-child)")) {
      expect(cell.textContent).not.toMatch(/USD/);
    }
    const cacRow = screen.getByText("CAC").closest("tr") as HTMLElement;
    const mrrRow = screen.getByText("MRR").closest("tr") as HTMLElement;
    expect(within(cacRow).getByText("USD")).toBeInTheDocument();
    expect(within(mrrRow).getByText("USD")).toBeInTheDocument();
  });

  it("un valor calculado de un mes en que falta un dato necesario se marca como arrastrado, con texto para lector de pantalla", () => {
    renderGrid();
    const row = screen.getByText("MRR").closest("tr") as HTMLElement;
    // Marzo: MRR trae valor pero Revenue no tiene dato ese mes.
    expect(within(row).getAllByText(/sin dato este mes: se muestra el último valor/i)).toHaveLength(1);
    expect(row.querySelector("[aria-label*='arrastrado']")).toBeNull();
    expect(screen.getByText(/Sin dato este mes: se muestra el último valor \(cursiva y subrayado punteado\)/)).toBeInTheDocument();
  });

  it("sin valores arrastrados la fila no marca nada", () => {
    renderGrid();
    const row = screen.getByText("Margen").closest("tr") as HTMLElement;
    expect(within(row).queryAllByText(/sin dato este mes/i)).toHaveLength(0);
  });

  it("una referencia con period_offset se mira en el mes desplazado: solo se marca si falta ahí", () => {
    renderGrid();
    const row = screen.getByText("CAC anterior").closest("tr") as HTMLElement;
    // Febrero (CAC cargado en enero): no es arrastrado. Mayo (CAC sin cargar en abril): sí.
    expect(within(row).getAllByText(/sin dato este mes: se muestra el último valor/i)).toHaveLength(1);
  });

  it("con has_source_data del servidor: false marca el valor repetido; true y null no marcan nada", () => {
    // MRR repite 155000 en enero a marzo; solo enero tiene dato de origen, febrero no se pudo verificar y marzo no tiene.
    evalState.hasSourceData = { mrr: { "2026-01": true, "2026-02": null, "2026-03": false } };
    try {
      renderGrid();
      const row = screen.getByText("MRR").closest("tr") as HTMLElement;
      const marks = within(row).getAllByText(/sin dato este mes: se muestra el último valor/i);
      expect(marks).toHaveLength(1);
      // El marcador no depende solo del color: subrayado punteado, cursiva, title y texto para lector de pantalla.
      expect(marks[0].closest("span[title]")).toHaveAttribute("title", expect.stringMatching(/sin dato este mes/i));
      expect(marks[0].closest("td")).toHaveTextContent("155.000");
      expect(within(row).queryByText(/arrastrado/i)).toBeNull();
    } finally {
      evalState.hasSourceData = undefined;
    }
  });

  it("con has_source_data presente para la métrica, la pista de dependencias no marca por su cuenta", () => {
    evalState.hasSourceData = { mrr: { "2026-01": true, "2026-02": true, "2026-03": true } };
    try {
      renderGrid();
      const row = screen.getByText("MRR").closest("tr") as HTMLElement;
      expect(within(row).queryAllByText(/sin dato este mes/i)).toHaveLength(0);
    } finally {
      evalState.hasSourceData = undefined;
    }
  });

  it("un has_source_data false sobre una celda sin valor no escribe nada", () => {
    evalState.hasSourceData = { mrr: { "2026-06": false } };
    try {
      renderGrid();
      const row = screen.getByText("MRR").closest("tr") as HTMLElement;
      expect(within(row).queryAllByText(/sin dato este mes/i)).toHaveLength(0);
    } finally {
      evalState.hasSourceData = undefined;
    }
  });

  it("la tabla tiene scroll horizontal y el último mes alcanzable", () => {
    renderGrid();
    expect(screen.getByRole("region", { name: /tabla anual/i })).toHaveClass("overflow-x-auto");
    expect(screen.getByText("Dic")).toBeInTheDocument();
  });

  it("mientras se evalúa no hay '—' en las filas calculadas: hay un indicador de carga", () => {
    renderGrid(true);
    const row = screen.getByText("MRR").closest("tr") as HTMLElement;
    expect(within(row).queryAllByText("—")).toHaveLength(0);
    expect(within(row).getAllByRole("status", { name: "Calculando" }).length).toBe(12);
  });

  it("las flechas de año son objetivos táctiles", () => {
    renderGrid();
    expect(screen.getByRole("button", { name: "Año anterior" })).toHaveClass("hit-target");
    expect(screen.getByRole("button", { name: "Año siguiente" })).toHaveClass("hit-target");
  });
});

describe("AnnualGrid: moneda por valor", () => {
  const cacRow = () => screen.getByText("CAC").closest("tr") as HTMLElement;
  const cells = (row: HTMLElement) => Array.from(row.querySelectorAll("td")).slice(1).map((c) => c.textContent ?? "");

  it("una fila de una sola moneda no repite el código en ninguna celda", () => {
    renderGrid(false, { currencies: { "2026-01": { cac: "USD" }, "2026-02": { cac: "USD" } } });
    expect(cells(cacRow()).join("|")).not.toMatch(/USD/);
  });

  it("un mes en otra moneda lleva su código; los demás no", () => {
    renderGrid(false, { currencies: { "2026-01": { cac: "USD" }, "2026-02": { cac: "EUR" } } });
    const c = cells(cacRow());
    expect(c[0]).toBe("12.500");
    expect(c[1]).toBe("EUR 12.500");
    expect(within(cacRow()).getByRole("button", { name: "CAC, EUR 12.500" })).toBeInTheDocument();
  });

  it("un mes con varias monedas muestra todas separadas por ' / ', sin elegir ni sumar, y no se edita", () => {
    renderGrid(false, { valuesByCurrency: { "2026-03": { cac: { USD: 100, ARS: 90000 } } } });
    const march = cells(cacRow())[2];
    expect(march.startsWith("USD 100,00 / ARS 90.000")).toBe(true);
    expect(within(cacRow()).getByText(/Corrígelos desde la vista mensual/)).toHaveClass("sr-only");
    expect(within(cacRow()).queryByRole("button", { name: /USD 100/ })).toBeNull();
  });

  it("la moneda 'none' de un mes con varias se muestra como 'sin moneda', nunca el texto crudo", () => {
    renderGrid(false, { valuesByCurrency: { "2026-03": { cac: { ARS: 1234.56, none: 10000 } } } });
    const march = cells(cacRow())[2];
    expect(march).toContain("sin moneda");
    expect(march).not.toMatch(/none/);
  });

  it("un valor cargado sin moneda en una fila con moneda lo dice", () => {
    renderGrid(false, { currencies: { "2026-02": { cac: null } } });
    expect(cells(cacRow())[1]).toBe("12.500 sin moneda");
  });

  it("sin datos de moneda por valor, la fila toma la moneda de su definición y ninguna celda dice 'sin moneda'", () => {
    renderGrid();
    expect(within(cacRow()).getByText("USD")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/sin moneda/i);
  });

  it("'Sin moneda' en la fila solo si ni la definición ni los valores declaran una", () => {
    const sinMoneda = def({ id: "m_x", name: "Gasto", input_key: "gasto" });
    renderGrid(false, { inputs: [sinMoneda], entries: { m_x: { "2026-1": 5 } } });
    expect(within(screen.getByText("Gasto").closest("tr") as HTMLElement).getByText("Sin moneda")).toBeInTheDocument();
  });

  it("el sufijo de moneda va pegado al nombre, sin partirse solo en otra línea", () => {
    const largo = def({ id: "m_l", name: "MRR Perdido (Churn) de clientes empresa con contrato anual", input_key: "churn", currency: "USD" });
    renderGrid(false, { inputs: [largo], entries: {} });
    const row = screen.getByText(/MRR Perdido/).closest("tr") as HTMLElement;
    const suffix = within(row).getByText("USD", { selector: "span.whitespace-nowrap" });
    expect(suffix.textContent?.startsWith(" ")).toBe(true);
    expect(suffix.textContent).not.toMatch(/·/);
    expect(suffix.parentElement?.textContent).toMatch(/anual\u00a0USD$/);
  });
});

describe("AnnualGrid: error al calcular", () => {
  it("muestra una línea con Reintentar de área táctil que vuelve a pedir las métricas", () => {
    evalState.error = true;
    evalState.retry.mockClear();
    renderGrid();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos calcular las métricas.");
    const btn = screen.getByRole("button", { name: "Reintentar" });
    expect(btn).toHaveClass("hit-target");
    fireEvent.click(btn);
    expect(evalState.retry).toHaveBeenCalledTimes(1);
    evalState.error = false;
  });

  it("sin error no hay aviso", () => {
    renderGrid();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("la región con scroll deja espacio para la columna fija al enfocar con teclado", () => {
    renderGrid();
    expect(screen.getByRole("region", { name: /tabla anual/i })).toHaveClass("scroll-pl-field-lg");
  });
});

describe("AnnualGrid: sufijo de moneda sin duplicar", () => {
  it("un nombre que ya termina en el código no lo repite", () => {
    const rev = def({ id: "m_r", name: "Revenue USD", input_key: "rev", currency: "USD" });
    renderGrid(false, { inputs: [rev], entries: {} });
    const row = screen.getByText(/Revenue USD/).closest("tr") as HTMLElement;
    expect(row.querySelector("span.whitespace-nowrap")).toBeNull();
    expect(row.textContent).toMatch(/Revenue USD(?!.*USD)/);
  });
});

describe("AnnualGrid: un número ilegible no se descarta en silencio", () => {
  it("un texto que no se lee como número queda pendiente y avisa", async () => {
    const onSaveBatch = vi.fn(async () => []);
    renderGrid(false, { onSaveBatch, entries: {} });
    const row = screen.getByText("Revenue").closest("tr") as HTMLElement;
    fireEvent.click(within(row).getAllByRole("button", { name: /sin dato/i, hidden: true })[0] ?? within(row).getAllByRole("button")[0]);
    const input = screen.getByLabelText("Revenue") as HTMLInputElement;
    // El navegador deja pasar un texto que Number() no entiende (por ejemplo con coma decimal y punto de miles).
    Object.defineProperty(input, "value", { configurable: true, get: () => "1.500,50", set: () => {} });
    fireEvent.change(input, { target: { value: "x" } });
    fireEvent.blur(input);
    fireEvent.click(await screen.findByRole("button", { name: "Guardar cambios" }));
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect((toast.error as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(
      "Revenue de ene 2026: no pudimos leer ese número. Escríbelo solo con cifras."
    );
    expect(onSaveBatch).toHaveBeenCalledWith([]);
    expect(screen.getByText("1 cambio sin guardar")).toBeInTheDocument();
  });
});

describe("AnnualGrid: lista de valores caída y número ilegible", () => {
  it("con recordsFailed no hay celdas editables: un aviso con un solo Reintentar", () => {
    const onRetryRecords = vi.fn();
    renderGrid(false, { recordsFailed: true, onRetryRecords, entries: {} });
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar los valores de la tabla anual.");
    expect(screen.queryByText("Sin dato")).toBeNull();
    const retry = screen.getAllByRole("button", { name: "Reintentar" });
    expect(retry).toHaveLength(1);
    fireEvent.click(retry[0]);
    expect(onRetryRecords).toHaveBeenCalled();
  });

  it("badInput no vacía un valor existente: conserva el anterior, lo deja pendiente y avisa", async () => {
    vi.mocked(toast.error).mockClear();
    const onSaveBatch = vi.fn(async () => []);
    renderGrid(false, { onSaveBatch });
    const row = screen.getByText("Revenue").closest("tr") as HTMLElement;
    fireEvent.click(within(row).getAllByRole("button")[1]);
    const input = screen.getByLabelText("Revenue") as HTMLInputElement;
    Object.defineProperty(input, "validity", { configurable: true, get: () => ({ badInput: true }) });
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    fireEvent.click(await screen.findByRole("button", { name: "Guardar cambios" }));
    await vi.waitFor(() => expect(onSaveBatch).toHaveBeenCalled());
    expect(onSaveBatch).toHaveBeenCalledWith([{ metricId: "m_rev", year: 2026, month: 1, value: 155000 }]);
    expect(toast.error).toHaveBeenCalledWith("Revenue de ene 2026: no pudimos leer ese número. Escríbelo solo con cifras.");
  });
});
