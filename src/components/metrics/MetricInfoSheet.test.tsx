import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MetricInfoSheet } from "@/components/metrics/MetricInfoSheet";
import type { MetricDef } from "@/lib/metrics";

vi.mock("@/components/metrics/MetricLineagePanel", () => ({ MetricLineagePanel: () => <div>panel de origen</div> }));

const metric = {
  id: "ltv-cac",
  name: "LTV/CAC",
  category: "revenue",
  metric_type: "calculated",
  input_key: null,
  value_type: "ratio",
  unit: "x",
  source: null,
  source_connection_id: null,
  description: "Relación entre el valor de un cliente y lo que cuesta conseguirlo.",
  why_it_matters: "Indica si la adquisición es rentable.",
  benchmark: "3x o más es saludable",
} as unknown as MetricDef;

describe("MetricInfoSheet: benchmarks", () => {
  it("no muestra el benchmark aunque la métrica lo traiga del backend", () => {
    render(
      <MemoryRouter>
        <MetricInfoSheet metric={metric} onClose={() => {}} numberFormat="es" numberFormatLoading={false} />
      </MemoryRouter>
    );
    expect(screen.getByText("Indica si la adquisición es rentable.")).toBeInTheDocument();
    expect(screen.queryByText("3x o más es saludable")).not.toBeInTheDocument();
    expect(screen.queryByText("Benchmark")).not.toBeInTheDocument();
  });
});

describe("MetricInfoSheet: formato de numeración (ADR-0069)", () => {
  const sheet = (numberFormat: "es" | "en" | null, numberFormatLoading = false) =>
    render(
      <MemoryRouter>
        <MetricInfoSheet
          metric={metric}
          onClose={() => {}}
          history={[{ year: 2026, month: 4, value: 13.5 }]}
          numberFormat={numberFormat}
          numberFormatLoading={numberFormatLoading}
        />
      </MemoryRouter>
    );

  it("el único período sale con el formato de la startup", () => {
    sheet("en");
    expect(screen.getByText(/13\.50x/)).toBeInTheDocument();
  });

  it("sin formato configurado, ya cargado, se lee como es", () => {
    sheet(null);
    expect(screen.getByText(/13,50x/)).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("mientras carga el formato muestra el skeleton y ninguna cifra", () => {
    sheet(null, true);
    expect(screen.getByRole("status")).toHaveTextContent("Cargando el valor de LTV/CAC");
    expect(screen.queryByText(/13[.,]50x/)).toBeNull();
  });
});

describe("MetricInfoSheet: acciones según quien mira", () => {
  it("sin onEdit (miembro) no hay Editar y el Asistente se llama 'Preguntar al Asistente' con la métrica elegida", () => {
    const onOpenAssistant = vi.fn();
    render(
      <MemoryRouter>
        <MetricInfoSheet metric={metric} onClose={() => {}} onOpenAssistant={onOpenAssistant} numberFormat="es" numberFormatLoading={false} />
      </MemoryRouter>
    );
    expect(screen.queryByRole("button", { name: /Editar/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Preguntar al Asistente" }));
    expect(onOpenAssistant).toHaveBeenCalledWith("ltv-cac");
  });
});

describe("MetricInfoSheet: texto del historial según quién puede cargar valores (C1)", () => {
  const one = [{ year: 2026, month: 4, value: 5 }];
  const render1 = (props: { canLoadValues?: boolean; onEdit?: () => void }) =>
    render(
      <MemoryRouter>
        <MetricInfoSheet metric={metric} onClose={() => {}} history={one} numberFormat="es" numberFormatLoading={false} {...props} />
      </MemoryRouter>
    );

  it("un miembro que puede cargar (sin Editar) lee 'Carga más meses'", () => {
    render1({ canLoadValues: true });
    // La métrica de este bloque es calculada: no se carga, se cargan los datos que usa.
    expect(screen.getByText(/Carga más meses de los datos que usa para ver la evolución\./)).toBeInTheDocument();
  });

  it("quien no carga valores lee que la evolución aparece con más meses, aunque pueda editar", () => {
    render1({ canLoadValues: false, onEdit: () => {} });
    expect(screen.getByText(/La evolución aparece cuando haya más meses\./)).toBeInTheDocument();
    expect(screen.queryByText(/Carga más meses/)).not.toBeInTheDocument();
  });
});

describe("MetricInfoSheet: el origen no se repite en una métrica de carga manual (C2)", () => {
  const show = (m: MetricDef) =>
    render(
      <MemoryRouter>
        <MetricInfoSheet metric={m} onClose={() => {}} allMetrics={[m]} rawFields={[]} numberFormat="es" numberFormatLoading={false} />
      </MemoryRouter>
    );

  it("una métrica input no dibuja el panel de origen", () => {
    show({ ...metric, metric_type: "input", input_key: "ltv" } as unknown as MetricDef);
    expect(screen.queryByText("panel de origen")).not.toBeInTheDocument();
  });

  it("una métrica calculada sí lo dibuja", () => {
    show(metric);
    expect(screen.getByText("panel de origen")).toBeInTheDocument();
  });
});
