// Tanda 22, grupo A: métricas y formato. Cada bloque reproduce un defecto del backlog.
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AnnualGrid } from "@/components/metrics/AnnualGrid";
import { MetricReadSummary } from "@/components/metrics/MetricReadSummary";
import { MetricValueCard } from "@/components/metrics/MetricValueCard";
import { PeriodSelect } from "@/components/metrics/PeriodSelect";
import { UnitGroupCharts } from "@/components/metrics/UnitGroupCharts";
import { PrivacyToggle } from "@/components/privacy/PrivacyToggle";
import { snapshotCells } from "@/components/investor/SharedReportValues";
import { StatTile } from "@/components/ds";
import { Checkbox } from "@/components/ui/checkbox";
import { TooltipProvider } from "@/components/ui/tooltip";
import { labelForCategory } from "@/lib/metricCategories";
import { notApplicable } from "@/lib/metricApplicability";
import { buildValueAxis, formatMetricUnit } from "@/lib/formatAmount";
import { formatCardValue } from "@/lib/reportCardValue";
import { formatPdfValue } from "@/lib/reportPdf";
import { buildLivePdfSections, buildSnapshotPdfSections } from "@/lib/reportPdfSections";
import { splitByScale, groupByUnit } from "@/lib/reportChartGroups";
import type { MetricDef } from "@/lib/metrics";

vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: () => ({
    values: { burn_multiple: { "2026-07": 1.5, "2026-08": -22.67 } },
    skipped: [],
    hasSourceData: {},
    loading: false,
    error: false,
    retry: vi.fn(),
  }),
}));

// jsdom no mide: Recharts no dibuja nada. El doble de Line expone si se dibujan puntos.
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children),
  LineChart: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Line: ({ dot, dataKey }: { dot: unknown; dataKey: string }) => <span data-testid="linea" data-key={dataKey} data-dot={dot ? "si" : "no"} />,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  ReferenceLine: () => null,
  Tooltip: () => null,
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

const arpu = def({ id: "arpu", name: "ARPU", input_key: "arpu", currency: "USD", unit: "USD" });
const burn = def({ id: "burn_multiple", name: "Burn Multiple", metric_type: "calculated", unit: "x", query: { type: "constant", value: 1 } });

function grid() {
  return render(
    <MemoryRouter>
      <AnnualGrid
        year={2026}
        onYearChange={() => {}}
        inputDefs={[arpu]}
        calcDefs={[burn]}
        allInputDefs={[arpu]}
        allCalcDefs={[burn]}
        entries={{ arpu: { "2026-8": 468.29 } }}
        onSaveBatch={async () => []}
        privacy={{}}
        onInfo={() => {}}
        companyId="c1"
        numberFormat="es"
      />
    </MemoryRouter>,
  );
}

describe("FND-15: editar una celda no cambia los anchos", () => {
  it("el contenido original sigue en el flujo y el campo se superpone", () => {
    grid();
    const original = screen.getByRole("button", { name: "468,29" });
    const cell = original.closest("td") as HTMLElement;
    fireEvent.click(original);
    const input = within(cell).getByRole("spinbutton");
    expect(original).toBeInTheDocument();
    expect(original).toHaveClass("invisible");
    expect(cell).toHaveClass("relative");
    expect(input.parentElement).toHaveClass("absolute");
  });

  it("una celda con cambio sin guardar no usa borde de celda (se pintaría sobre la columna fija)", () => {
    grid();
    const original = screen.getByRole("button", { name: "468,29" });
    const cell = original.closest("td") as HTMLElement;
    fireEvent.click(original);
    const input = within(cell).getByRole("spinbutton");
    fireEvent.change(input, { target: { value: "500" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(cell.className).not.toMatch(/\bborder\b|pending/);
    expect(cell.querySelector("button")?.className).toMatch(/pendingButton/);
  });

  it("la tarjeta sin contexto reserva la línea para medir lo mismo que las vecinas", () => {
    const { container, rerender } = render(<StatTile label="A" value="1" />);
    const withSpacer = container.querySelectorAll("[aria-hidden='true']").length;
    expect(withSpacer).toBeGreaterThan(0);
    rerender(<StatTile label="A" value="1" context="Sin comparación" />);
    expect(container.querySelectorAll("[aria-hidden='true']").length).toBeLessThan(withSpacer);
  });

  it("la celda no anima la visibilidad (transition-all deja el foco en body)", () => {
    grid();
    const button = screen.getByRole("button", { name: "468,29" });
    expect(button.className).not.toMatch(/transition-all/);
  });

  it.each(["{Escape}", "{Enter}"])("al cerrar con %s el foco vuelve al botón de la celda", (key) => {
    grid();
    const original = screen.getByRole("button", { name: "468,29" });
    const cell = original.closest("td") as HTMLElement;
    fireEvent.click(original);
    const input = within(cell).getByRole("spinbutton");
    fireEvent.keyDown(input, { key: key.slice(1, -1) });
    expect(within(cell).queryByRole("spinbutton")).toBeNull();
    expect(cell.querySelector("button")).toHaveFocus();
  });
});

describe("FND-16: Burn Multiple negativo", () => {
  it("la regla vale por id o por standard_key, solo para negativos, y nunca para un faltante", () => {
    expect(notApplicable({ id: "burn_multiple" }, -1)).toBe(true);
    expect(notApplicable({ id: "uuid", standard_key: "burn_multiple" }, -0.5)).toBe(true);
    expect(notApplicable({ id: "burn_multiple" }, 2)).toBe(false);
    expect(notApplicable({ id: "burn_multiple" }, null)).toBe(false);
    expect(notApplicable({ id: "margen" }, -5)).toBe(false);
  });

  it("la grilla anual dice No aplica y explica cuándo", () => {
    grid();
    const row = screen.getByText("Burn Multiple").closest("tr") as HTMLElement;
    expect(row.textContent).toContain("No aplica");
    expect(row.textContent).toContain("1,50x");
    expect(row.textContent).not.toContain("-22");
    expect(screen.getAllByText(/No aplica cuando el MRR neto nuevo es cero o negativo/).length).toBeGreaterThan(0);
  });

  it("la tarjeta dice No aplica con un contexto corto (la explicación vive en el detalle)", () => {
    render(<MetricValueCard name="Burn Multiple" unit="x" onInfo={() => {}} current={null} notApplicable missing={[]} change={null} sparkData={[]} />);
    expect(screen.getByText("No aplica")).toBeInTheDocument();
    expect(screen.getByText("Sin crecimiento o sin gasto")).toBeInTheDocument();
    expect(screen.queryByText(/cuando no hay gasto neto/)).toBeNull();
  });

  const section = { title: "S", blocks: [{ metric_id: "burn_multiple" }] };

  it("el PDF en vivo no imprime el número negativo ni lo dibuja", () => {
    const [s] = buildLivePdfSections({
      sections: [section] as never,
      metricById: { burn_multiple: burn },
      period: { month: 8, year: 2026 },
      currentInputs: {},
      prevInputs: {},
      historyInputs: [],
      rawFieldValuesByPeriod: {},
      evaluatedValues: { burn_multiple: { "2026-07": 1.5, "2026-08": -22.67 } },
      currencies: {},
    });
    expect(s.blocks[0]).toMatchObject({ current: null, change: null, notApplicable: true });
    expect(s.blocks[0].spark[5]).toBeNull();
    expect(s.blocks[0].spark[4]).toBe(1.5);
  });

  it("la versión fija (PDF y pantalla) tampoco", () => {
    const snapshot = { "2026-08": { burn_multiple: { none: -22.67 } } };
    const [s] = buildSnapshotPdfSections({ sections: [section] as never, metricById: { burn_multiple: burn }, valuesSnapshot: snapshot, periodStr: "2026-08" });
    expect(s.blocks[0]).toMatchObject({ current: null, notApplicable: true });
    expect(snapshotCells(burn, snapshot["2026-08"].burn_multiple, "es")[0].text).toBe("No aplica");
  });
});

describe("FND-17: un solo formato", () => {
  it.each([
    [468.29, "$468,29"],
    [466, "$466,00"],
    [33200, "$33.200"],
    [33200.5, "$33.201"],
    [0, "$0,00"],
    [466.5, "$466,50"],
  ])("dinero %s se lee igual en el reporte", (value, text) => {
    expect(formatCardValue(value, "USD", "es")).toBe(text);
    // Vista previa (tarjeta) y PDF usan la misma cadena que el editor.
    const { unmount } = render(<MetricValueCard name="ARPU" unit="USD" onInfo={() => {}} current={value} missing={[]} change={null} sparkData={[]} numberFormat="es" />);
    expect(screen.getByText(text)).toBeInTheDocument();
    unmount();
    expect(formatPdfValue(value, "$", "es")).toBe(text);
  });

  it("ratios, porcentajes y meses con decimales fijos en el reporte y el PDF", () => {
    expect(formatCardValue(2.5, "x", "es")).toBe("2,50x");
    expect(formatPdfValue(2.5, "x", "es")).toBe("2,50x");
    expect(formatPdfValue(15, "%", "es")).toBe(formatCardValue(15, "%", "es"));
  });

  const labelsOf = (values: (number | null)[], unit: string | null, nf: "es" | "en" = "es", opts?: Parameters<typeof buildValueAxis>[3]) => {
    const axis = buildValueAxis(values, unit, nf, opts);
    return axis.ticks.map(axis.format);
  };
  const decimalsOf = (label: string) => (label.match(/[.,](\d+)(?=\D*$)/)?.[1].length ?? 0);

  it("serie plana en millones: marcas distintas y mismos decimales", () => {
    const labels = labelsOf(Array(6).fill(98_765_432), "USD");
    expect(new Set(labels).size).toBe(labels.length);
    expect(new Set(labels.map(decimalsOf)).size).toBe(1);
    expect(labels.every((l) => l.endsWith("M"))).toBe(true);
  });

  it.each([
    ["miles planos", Array(6).fill(1234), "USD"],
    ["rango chico en miles", [1000, 1050, 1100, 1150], "USD"],
    ["rango chico en millones", [1_160_000, 1_200_000, 1_240_000], "USD"],
    ["millones", [3_000_000, 48_000_000, 98_765_432], "USD"],
    ["miles de millones", [1_500_000_000, 2_400_000_000], "USD"],
    ["negativos", [-5_400_000, -1_200_000], "USD"],
    ["cruza el cero", [-80, 120], "USD"],
    ["cero constante", [0, 0, 0], "USD"],
    ["ratio", [0.5, 1, 1.5], "x"],
    ["ratio plano", Array(5).fill(1.37), "x"],
    ["porcentaje", [0.25, 0.3], "%"],
    ["porcentaje plano", Array(5).fill(35), "%"],
    ["meses", [11.9, 12.1], "meses"],
    ["conteo plano", Array(5).fill(66), null],
    ["sin dato", [null, null], "USD"],
  ] as const)("%s: ningún rótulo repetido y decimales uniformes", (_n, values, unit) => {
    for (const nf of ["es", "en"] as const) {
      const labels = labelsOf([...values], unit, nf);
      expect(new Set(labels).size).toBe(labels.length);
      expect(new Set(labels.map(decimalsOf)).size).toBe(1);
      expect(labels.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("el signo negativo va delante del símbolo en toda la app", () => {
    expect(formatMetricUnit(-30000, "USD", "es", true)).toBe("-$30k");
    expect(formatMetricUnit(-58.5, "USD", "es", true)).toBe("-$58,50");
    expect(formatCardValue(-58500, "USD", "es")).toBe("-$58.500");
    expect(formatPdfValue(-58500, "$", "es")).toBe("-$58.500");
    expect(buildValueAxis([-150000, 0], "USD", "es").ticks.map(buildValueAxis([-150000, 0], "USD", "es").format)[0]).toBe("-$150k");
  });

  it("un cero en el eje no lleva decimales ni sufijo", () => {
    for (const vals of [[0, 5_000_000], [0, 20_000], [-3_000_000, 0]]) {
      const axis = buildValueAxis(vals, "USD", "es");
      expect(axis.ticks.map(axis.format)).toContain("$0");
    }
  });

  it("formatos concretos", () => {
    expect(labelsOf([1000, 1150], "USD")).toEqual(["$1.000", "$1.050", "$1.100", "$1.150"]);
    expect(labelsOf([0.5, 1.5], "x")).toEqual(["0,50x", "0,75x", "1,00x", "1,25x", "1,50x"]);
    expect(labelsOf([-80, 120], "USD")[0]).toBe("-$100");
  });

  it("el eje de % de cambio lleva un decimal y signo", () => {
    const labels = labelsOf([-3.2, 5.1], null, "es", { includeZero: true, percentChange: true });
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels.every((l) => /%$/.test(l) && decimalsOf(l.replace("%", "")) === 1)).toBe(true);
    expect(labels.some((l) => l.startsWith("+"))).toBe(true);
  });
});

const chartSeries = (name: string, spark: (number | null)[], unit: string | null = null) => ({ name, unit, spark, current: spark[spark.length - 1] });

describe("FND-18: escalas y huecos", () => {
  it("las series chicas van a su propio gráfico", () => {
    const groups = splitByScale(groupByUnit([chartSeries("Clientes", [66]), chartSeries("Nuevos", [6]), chartSeries("Perdidos", [1])]));
    expect(groups.map((g) => [g.key, g.items.map((s) => s.name)])).toEqual([
      ["Sin unidad", ["Clientes"]],
      ["Sin unidad (escala menor)", ["Nuevos", "Perdidos"]],
    ]);
  });

  it("un mes aislado se dibuja como punto y los meses sin dato se dicen", () => {
    render(<UnitGroupCharts series={[chartSeries("CAC", [null, null, 900, null, 1000, 1100], "USD")]} months={["abr", "may", "jun", "jul", "ago", "sep"]} numberFormat="es" numberFormatLoading={false} />);
    expect(screen.getByTestId("linea")).toHaveAttribute("data-dot", "si");
    expect(screen.getByText("CAC: sin dato en abr, may y jul.")).toBeInTheDocument();
  });
});

describe("FND-32: categorías y visibilidad", () => {
  it("las cinco categorías conocidas salen en español y las propias como antes", () => {
    expect(["revenue", "cash_efficiency", "team", "acquisition", "retention"].map(labelForCategory)).toEqual([
      "Ingresos",
      "Caja y eficiencia",
      "Equipo",
      "Adquisición",
      "Retención",
    ]);
    expect(labelForCategory("operaciones_locales")).toBe("Operaciones locales");
  });

  it("el candado no dice que la métrica es solo tuya", () => {
    const { rerender } = render(
      <TooltipProvider>
        <PrivacyToggle isPublic={false} onChange={() => {}} />
      </TooltipProvider>,
    );
    expect(screen.getByRole("button", { name: "Solo la ve tu equipo" })).toBeInTheDocument();
    rerender(
      <TooltipProvider>
        <PrivacyToggle isPublic onChange={() => {}} />
      </TooltipProvider>,
    );
    expect(screen.getByRole("button", { name: "La ven tu equipo y los fondos con los que compartas un reporte que la incluya" })).toBeInTheDocument();
  });
});

describe("FND-14: casillas cuadradas", () => {
  it("ui/checkbox es la casilla del sistema, no la de 16 px con radio de botón", () => {
    render(<Checkbox aria-label="x" />);
    const box = screen.getByRole("checkbox");
    expect(box).not.toHaveClass("rounded-btn");
    expect(box).not.toHaveClass("h-4");
  });
});

describe("INV-47: el mes usa el mismo desplegable que el resto", () => {
  it("no es un select nativo y muestra el mes fuera de la ventana de 12", () => {
    const { container } = render(<PeriodSelect period={{ month: 3, year: 2020 }} onChange={() => {}} />);
    expect(container.querySelector("select:not([aria-hidden])")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Seleccionar período" })).toHaveTextContent("2020");
  });
});

describe("INV-60: origen y fórmula por separado", () => {
  it("un dato de entrada dice de dónde viene y no promete un cálculo", () => {
    render(<MetricReadSummary metric={arpu} />);
    expect(screen.getByText("De dónde viene")).toBeInTheDocument();
    expect(screen.getByText("Se carga a mano cada mes.")).toBeInTheDocument();
    expect(screen.queryByText("Cómo se calcula")).toBeNull();
  });

  it("una calculada muestra los dos apartados", () => {
    const calc = def({ id: "c", name: "Doble", metric_type: "calculated", query: { type: "arithmetic", operator: "*", left: { type: "metric_ref", metric_id: "arpu" }, right: { type: "constant", value: 2 } } });
    render(<MetricReadSummary metric={calc} allMetrics={[arpu, calc]} />);
    expect(screen.getByText("Se calcula con otras métricas.")).toBeInTheDocument();
    expect(screen.getByText("Cómo se calcula")).toBeInTheDocument();
    expect(screen.getByText("ARPU × 2")).toBeInTheDocument();
  });
});

describe("INV-23: solo lo que abre algo se ve pulsable", () => {
  it("la tarjeta que abre lleva flecha oculta al lector y la estática no", () => {
    const { container, rerender } = render(<StatTile label="MRR" value="$1" onOpen={() => {}} />);
    expect(container.querySelector(".lucide-chevron-right")).toHaveAttribute("aria-hidden", "true");
    rerender(<StatTile label="MRR" value="$1" />);
    expect(container.querySelector(".lucide-chevron-right")).toBeNull();
  });
});
