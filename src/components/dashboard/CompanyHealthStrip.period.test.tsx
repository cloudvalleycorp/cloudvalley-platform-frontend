import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CompanyHealthStrip } from "@/components/dashboard/CompanyHealthStrip";
import { kpiGridClass, kpiTileReading } from "@/lib/dashboardKpis";
import type { MetricDef } from "@/lib/metrics";

// Mes de referencia = último mes cerrado. Hoy es 15 de diciembre de 2026: referencia noviembre, mes en curso diciembre.
const navigate = vi.hoisted(() => vi.fn());
vi.mock("react-router-dom", async (orig) => ({ ...(await orig<typeof import("react-router-dom")>()), useNavigate: () => navigate }));
vi.mock("@/components/metrics/KpiPickerDialog", () => ({ KpiPickerDialog: () => null }));
vi.mock("@/components/metrics/MetricInfoSheet", () => ({
  MetricInfoSheet: ({ metric, history, onClose }: { metric: MetricDef; history: { year: number; month: number }[]; onClose: () => void }) => (
    <div role="dialog" aria-label={`Ficha ${metric.name}`}>
      {history.map((h) => `${h.year}-${h.month}`).join(",")}
      <button onClick={onClose}>Cerrar ficha</button>
    </div>
  ),
}));

const arpu = { id: "arpu", name: "ARPU", unit: "USD", metric_type: "calculated", value_type: null, input_key: null, currency: null } as unknown as MetricDef;
type Extra = Partial<React.ComponentProps<typeof CompanyHealthStrip>>;
const renderIt = (series: Record<string, number | null>, extra: Extra = {}) =>
  render(
    <MemoryRouter>
      <CompanyHealthStrip
        metrics={[arpu]}
        selectedIds={["arpu"]}
        values={{ arpu: series }}
        loading={false}
        monthLabel="noviembre"
        saving={false}
        onChangeSelected={vi.fn(async () => ({ ok: true as const }))}
        numberFormat={null}
        {...extra}
      />
    </MemoryRouter>,
  );
const at = (y: number, m: number, d = 15) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(y, m - 1, d));
};

beforeEach(() => navigate.mockReset());
afterEach(() => vi.useRealTimers());

describe("KPIs del Dashboard: regla por tarjeta", () => {
  it("valor en el mes de referencia: se muestra con delta y la frase de mes", () => {
    at(2026, 12);
    renderIt({ "2026-10": 100, "2026-11": 110, "2026-12": null });
    expect(screen.getByText("$110,00")).toBeInTheDocument();
    expect(screen.getByText(/vs\. octubre/)).toBeInTheDocument();
    expect(screen.getByText("Datos de noviembre")).toBeInTheDocument();
  });

  it("sin valor en la referencia: el más reciente, de un mes cerrado, con su mes y delta; sin frase de mes", () => {
    at(2026, 12);
    renderIt({ "2026-09": 90, "2026-10": 100, "2026-11": null, "2026-12": null });
    expect(screen.getByText("Dato de octubre")).toBeInTheDocument();
    expect(screen.getByText(/vs\. septiembre/)).toBeInTheDocument();
    expect(screen.queryByText(/^Datos de/)).not.toBeInTheDocument();
  });

  it("el hueco: valor en septiembre y en diciembre, nada en octubre ni noviembre: se ve diciembre en curso, sin delta", () => {
    at(2026, 12);
    renderIt({ "2026-09": 90, "2026-10": null, "2026-11": null, "2026-12": 120 });
    expect(screen.getByText("$120,00")).toBeInTheDocument();
    expect(screen.getByText("Dato de diciembre, mes en curso")).toBeInTheDocument();
    expect(screen.queryByText("Sin comparación")).not.toBeInTheDocument();
    expect(screen.queryByText(/vs\./)).not.toBeInTheDocument();
    expect(screen.queryByText(/Dato parcial/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Datos de/)).not.toBeInTheDocument();
  });

  it("sin ningún valor: con permiso carga el mes de referencia y enlaza a su period; sin permiso, Sin dato en ese mes", () => {
    at(2026, 12);
    const a = renderIt({});
    expect(screen.getByText("Cargar el dato de noviembre")).toBeInTheDocument();
    expect(screen.getByText("Datos de noviembre")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Cargar el dato de noviembre"));
    expect(navigate).toHaveBeenCalledWith("/metrics?tab=explorer&period=2026-11&load=arpu");
    a.unmount();
    renderIt({}, { writeBlocked: "Tu startup está en solo lectura." });
    expect(screen.getByText("Sin dato en noviembre")).toBeInTheDocument();
  });

  it("un mes de otro año lleva el año", () => {
    at(2027, 2);
    renderIt({ "2026-10": 100, "2026-11": null }, { monthLabel: "enero" });
    expect(screen.getByText("Dato de octubre 2026")).toBeInTheDocument();
  });

  it("primer día del mes y enero: la referencia es el mes anterior y el año anterior lleva año", () => {
    at(2027, 1, 1);
    expect(kpiTileReading({ "2026-12": 5, "2027-01": 7 }, "2026-12", "2027-01")).toMatchObject({ kind: "reference", period: "2026-12" });
    expect(kpiTileReading({ "2026-11": 5, "2027-01": 7 }, "2026-12", "2027-01")).toMatchObject({ kind: "latest", period: "2027-01", current: true });
    renderIt({ "2026-12": 50, "2027-01": null }, { monthLabel: "diciembre 2026" });
    expect(screen.getByText("Datos de diciembre 2026")).toBeInTheDocument();
  });
});

describe("KPIs del Dashboard: ficha de definición", () => {
  it("una tarjeta con valor abre la ficha con el historial (incluye el mes en curso) y cierra", () => {
    at(2026, 12);
    renderIt({ "2026-10": 100, "2026-11": 110, "2026-12": 120 });
    const card = screen.getByRole("button", { name: /ARPU/ });
    card.focus();
    fireEvent.click(card);
    expect(screen.getByRole("dialog", { name: "Ficha ARPU" })).toHaveTextContent("2026-12");
    fireEvent.click(screen.getByText("Cerrar ficha"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("en solo lectura la tarjeta con dato sigue abriendo la ficha", () => {
    at(2026, 12);
    renderIt({ "2026-11": 110 }, { writeBlocked: "Tu startup está en solo lectura." });
    fireEvent.click(screen.getByRole("button", { name: /ARPU/ }));
    expect(screen.getByRole("dialog", { name: "Ficha ARPU" })).toBeInTheDocument();
  });
});

describe("KPIs del Dashboard: encabezado y solo lectura", () => {
  it("la sección se llama KPIs principales y el botón no lleva contador", () => {
    at(2026, 12);
    renderIt({ "2026-11": 110 });
    expect(screen.getByRole("heading", { name: "KPIs principales" })).toBeInTheDocument();
    expect(screen.queryByText("Cómo estamos")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Elegir KPIs" })).toBeEnabled();
  });

  it("en solo lectura el botón queda deshabilitado y la explicación se ve una vez (o ninguna si la muestra la guía)", () => {
    at(2026, 12);
    const a = renderIt({ "2026-11": 110 }, { writeBlocked: "Tu startup está en solo lectura." });
    expect(screen.getByRole("button", { name: "Elegir KPIs" })).toBeDisabled();
    expect(screen.getAllByText("Tu startup está en solo lectura.")).toHaveLength(1);
    a.unmount();
    renderIt({ "2026-11": 110 }, { writeBlocked: "Tu startup está en solo lectura.", showWriteBlockedNote: false });
    expect(screen.getByRole("button", { name: "Elegir KPIs" })).toBeDisabled();
    expect(screen.queryByText("Tu startup está en solo lectura.")).not.toBeInTheDocument();
  });
});

describe("rejilla de KPIs", () => {
  const cols = (n: number) => kpiGridClass(n);
  it("n <= 2: dos columnas; n = 4: 2x2 hasta 2xl, sin 3 columnas", () => {
    expect(cols(1)).toBe("grid gap-4 sm:grid-cols-2");
    expect(cols(2)).toBe("grid gap-4 sm:grid-cols-2");
    expect(cols(4)).not.toContain("xl:grid-cols-3");
    expect(cols(4)).toContain("2xl:grid-cols-4");
  });
  it("desde 2xl elige 3 o 4 columnas por la última fila más llena, empate a 4", () => {
    expect(cols(3)).not.toContain("2xl:grid-cols-4");
    expect(cols(5)).not.toContain("2xl:grid-cols-4");
    expect(cols(7)).toContain("2xl:grid-cols-4");
    expect(cols(10)).toContain("2xl:grid-cols-4");
    expect(cols(12)).toContain("2xl:grid-cols-4");
    expect(cols(5)).toContain("xl:grid-cols-3");
  });
});
