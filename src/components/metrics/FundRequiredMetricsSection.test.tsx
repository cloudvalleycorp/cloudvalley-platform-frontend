import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FundRequiredMetricsSection } from "@/components/metrics/FundRequiredMetricsSection";
import type { FundRequiredMetricRow } from "@/lib/metricRequirements";
import type { MetricDef } from "@/lib/metrics";

const fetchSuggestedLinks = vi.hoisted(() => vi.fn(async (_id: string): Promise<unknown[]> => []));
vi.mock("@/hooks/useMetricRequirementFulfillment", () => ({
  fetchSuggestedLinks,
  useMetricRequirementFulfillment: () => ({ linkMetric: vi.fn(), unlinkMetric: vi.fn(), setApplicability: vi.fn(), saving: false }),
}));

const row = { requirement_id: "r1", name: "MRR", source_fund_name: "Fondo Norte", unit: "USD", periodicity: "monthly", description: null, compliance_status: "ok", linked_own_metric_id: "m1" } as unknown as FundRequiredMetricRow;
const metric = { id: "m1", name: "MRR propio" } as unknown as MetricDef;
const renderIt = (privacy?: Record<string, boolean>) => render(<FundRequiredMetricsSection rows={[row]} ownMetrics={[metric]} privacy={privacy} onChanged={vi.fn()} onCreateNew={vi.fn()} />);

describe("Requisitos de los fondos: consentimiento por vínculo (D96)", () => {
  it("avisa que el fondo ve el valor en vivo de todos los períodos hasta que se desvincule", () => {
    renderIt({ m1: true });
    expect(screen.getByText(/Fondo Norte va a ver el valor en vivo de esta métrica, de todos los períodos, hasta que se desvincule\./)).toBeInTheDocument();
    expect(screen.queryByText(/oculta por privacidad/)).not.toBeInTheDocument();
  });
  it("si la métrica está oculta por privacidad lo dice", () => {
    renderIt({ m1: false });
    expect(screen.getByText(/oculta por privacidad: no se le muestra al fondo mientras esté oculta/)).toBeInTheDocument();
  });
  it("sin vínculo no muestra el aviso", () => {
    render(<FundRequiredMetricsSection rows={[{ ...row, linked_own_metric_id: null } as FundRequiredMetricRow]} ownMetrics={[metric]} onChanged={vi.fn()} onCreateNew={vi.fn()} />);
    expect(screen.queryByText(/va a ver el valor en vivo/)).not.toBeInTheDocument();
  });
});

describe("Vincular métrica", () => {
  const unlinked = { ...row, linked_own_metric_id: null, value_type: "money" } as unknown as FundRequiredMetricRow;
  const own = [
    { id: "a", name: "Ingresos", value_type: "money", description: "Ingresos del mes" },
    { id: "b", name: "Clientes", value_type: "count", description: null },
    { id: "c", name: "Caja", value_type: "money", description: null },
  ] as unknown as MetricDef[];
  const open = async (onCreateNew = vi.fn(), metrics = own) => {
    render(<FundRequiredMetricsSection rows={[unlinked]} ownMetrics={metrics} onChanged={vi.fn()} onCreateNew={onCreateNew} />);
    fireEvent.click(screen.getByRole("button", { name: "Vincular métrica" }));
  };

  it("si falla la carga de sugeridas muestra Reintentar y no el vacío", async () => {
    fetchSuggestedLinks.mockRejectedValueOnce(new Error("500"));
    await open();
    expect(await screen.findByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.queryByText(/No tienes una métrica que sirva/)).not.toBeInTheDocument();
    fetchSuggestedLinks.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument());
  });

  it("el selector solo ofrece el mismo tipo y no repite las sugeridas; Vincular parte deshabilitado", async () => {
    fetchSuggestedLinks.mockResolvedValueOnce([{ metric_id: "a", name: "Ingresos", score: 1, reason: "texto interno" }]);
    await open();
    expect(await screen.findByText("Ingresos del mes")).toBeInTheDocument();
    expect(screen.queryByText("texto interno")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vincular" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Ver otras de tus métricas" }));
    expect(screen.getByRole("combobox", { name: "Otras de tus métricas" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
    expect(await screen.findByRole("option", { name: "Caja" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Clientes" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Ingresos" })).not.toBeInTheDocument();
  });

  it("un requisito trimestral no ofrece métricas mensuales y muestra el estado vacío", async () => {
    const quarterly = { ...unlinked, periodicity: "quarterly" } as unknown as FundRequiredMetricRow;
    const monthly = [{ id: "a", name: "Ingresos", value_type: "money", periodicity: "monthly" }] as unknown as MetricDef[];
    fetchSuggestedLinks.mockResolvedValueOnce([]);
    render(<FundRequiredMetricsSection rows={[quarterly]} ownMetrics={monthly} onChanged={vi.fn()} onCreateNew={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Vincular métrica" }));
    expect(await screen.findByText(/No tienes una métrica que sirva/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver otras de tus métricas" })).not.toBeInTheDocument();
  });

  it("las sugeridas son un radio group: elegir una habilita Vincular", async () => {
    fetchSuggestedLinks.mockResolvedValueOnce([{ metric_id: "a", name: "Ingresos", score: 1, reason: "x" }]);
    await open();
    expect(await screen.findByText("Elige una métrica para habilitar Vincular.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Ingresos/ }));
    expect(screen.getByRole("button", { name: "Vincular" })).toBeEnabled();
  });

  it("el foco inicial no cae en Cancelar: va al diálogo y, al cargar, a la primera tarjeta", async () => {
    fetchSuggestedLinks.mockResolvedValueOnce([{ metric_id: "a", name: "Ingresos", score: 1, reason: "x" }]);
    await open();
    expect(screen.getByRole("button", { name: "Cancelar" })).not.toHaveFocus();
    const radio = await screen.findByRole("radio", { name: /Ingresos/ });
    await waitFor(() => expect(radio).toHaveFocus());
    expect(screen.getByRole("button", { name: "Cancelar" })).not.toHaveFocus();
  });

  it("sin sugeridas ni otras dice que no hay y Crear métrica llama a onCreateNew", async () => {
    fetchSuggestedLinks.mockResolvedValueOnce([]);
    const onCreateNew = vi.fn();
    await open(onCreateNew, [own[1]]);
    expect(await screen.findByText("No tienes una métrica que sirva para este pedido.")).toBeInTheDocument();
    expect(screen.getByText("Crea una métrica para poder vincularla a este pedido.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Crear métrica" }));
    expect(onCreateNew).toHaveBeenCalledWith(unlinked);
  });

  it("'Crear métrica' va junto a 'Ver otras de tus métricas', dentro del área reservada", async () => {
    fetchSuggestedLinks.mockResolvedValueOnce([{ metric_id: "a", name: "Ingresos", score: 1, reason: "x" }]);
    await open();
    const more = await screen.findByRole("button", { name: "Ver otras de tus métricas" });
    expect(more.parentElement).toContainElement(screen.getByRole("button", { name: "Crear métrica" }));
  });

  it("mientras carga reserva la línea de ayuda para que el diálogo no cambie de alto", async () => {
    fetchSuggestedLinks.mockReturnValueOnce(new Promise(() => {}));
    await open();
    const reserve = document.querySelector('p[aria-hidden="true"].invisible');
    expect(reserve).not.toBeNull();
  });

  describe("periodicidad del pedido", () => {
    const quarterly = { ...unlinked, periodicity: "quarterly" } as unknown as FundRequiredMetricRow;
    const m = (id: string, name: string, periodicity?: string | null) => ({ id, name, value_type: "money", description: null, ...(periodicity === undefined ? {} : { periodicity }) });
    const openQ = (metrics: unknown[]) => {
      render(<FundRequiredMetricsSection rows={[quarterly]} ownMetrics={metrics as MetricDef[]} onChanged={vi.fn()} onCreateNew={vi.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: "Vincular métrica" }));
    };

    it("pedido trimestral: solo ofrece las métricas trimestrales", async () => {
      fetchSuggestedLinks.mockResolvedValueOnce([]);
      openQ([m("a", "Mensual", "monthly"), m("b", "Trimestral", "quarterly")]);
      fireEvent.click(await screen.findByRole("button", { name: "Ver otras de tus métricas" }));
      fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
      expect(await screen.findByRole("option", { name: "Trimestral" })).toBeInTheDocument();
      expect(screen.queryByRole("option", { name: "Mensual" })).not.toBeInTheDocument();
    });

    it("pedido trimestral con todas mensuales: muestra el estado vacío", async () => {
      fetchSuggestedLinks.mockResolvedValueOnce([]);
      openQ([m("a", "Mensual 1", "monthly"), m("c", "Mensual 2", "monthly")]);
      expect(await screen.findByText("No tienes una métrica que sirva para este pedido.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Ver otras de tus métricas" })).not.toBeInTheDocument();
    });

    it("pedido trimestral: las métricas sin periodicity (estándar, mensuales para el servidor) no se ofrecen", async () => {
      fetchSuggestedLinks.mockResolvedValueOnce([]);
      openQ([m("a", "Sin dato"), m("b", "Nula", null)]);
      expect(await screen.findByText("No tienes una métrica que sirva para este pedido.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Ver otras de tus métricas" })).not.toBeInTheDocument();
    });

    it("pedido mensual: las métricas sin periodicity sí se ofrecen", async () => {
      fetchSuggestedLinks.mockResolvedValueOnce([]);
      render(<FundRequiredMetricsSection rows={[unlinked]} ownMetrics={[m("a", "Sin dato"), m("b", "Nula", null), m("c", "Trim", "quarterly")] as MetricDef[]} onChanged={vi.fn()} onCreateNew={vi.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: "Vincular métrica" }));
      fireEvent.click(await screen.findByRole("button", { name: "Ver otras de tus métricas" }));
      fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
      expect(await screen.findByRole("option", { name: "Sin dato" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: "Nula" })).toBeInTheDocument();
      expect(screen.queryByRole("option", { name: "Trim" })).not.toBeInTheDocument();
    });
  });
});

describe("Vincular métrica: el miembro no crea métricas", () => {
  const unlinked = { ...row, linked_own_metric_id: null, value_type: "money" } as unknown as FundRequiredMetricRow;
  it("sin canCreate no hay 'Crear métrica' y se dice a quién pedirla", async () => {
    render(<FundRequiredMetricsSection rows={[unlinked]} ownMetrics={[]} onChanged={vi.fn()} onCreateNew={vi.fn()} canCreate={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Vincular métrica" }));
    expect(await screen.findByText("Si falta una métrica, pídele al dueño de tu startup que la cree.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear métrica" })).not.toBeInTheDocument();
  });
  it("el dueño sigue viendo 'Crear métrica'", async () => {
    render(<FundRequiredMetricsSection rows={[unlinked]} ownMetrics={[]} onChanged={vi.fn()} onCreateNew={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Vincular métrica" }));
    expect(await screen.findByRole("button", { name: "Crear métrica" })).toBeInTheDocument();
  });
});
