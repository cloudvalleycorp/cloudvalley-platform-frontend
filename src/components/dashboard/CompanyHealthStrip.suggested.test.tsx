import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CompanyHealthStrip } from "@/components/dashboard/CompanyHealthStrip";
import type { MetricDef } from "@/lib/metrics";

// D196: lista sugerida (nunca configurada) con su rótulo, y los dos vacíos separados.
vi.mock("@/components/metrics/KpiPickerDialog", () => ({
  KpiPickerDialog: ({ open, defaultIds, onSave, onOpenChange }: { open: boolean; defaultIds: string[]; onSave: (ids: string[]) => void; onOpenChange: (o: boolean) => void }) =>
    open ? (
      <div>
        selector abierto
        <button onClick={() => onOpenChange(false)}>Cancelar</button>
        <button onClick={() => onSave(defaultIds)}>Guardar</button>
      </div>
    ) : null,
}));

const LINE = "Son las cifras estándar de tu startup. Para elegir otras, usa el botón Elegir KPIs.";
const arpu = { id: "arpu", name: "ARPU", unit: "USD", metric_type: "calculated", value_type: null, input_key: null, currency: null, metric_class: "standard", standard_key: "mrr" } as unknown as MetricDef;

type Extra = Partial<React.ComponentProps<typeof CompanyHealthStrip>>;
const renderIt = (extra: Extra = {}) =>
  render(
    <MemoryRouter>
      <CompanyHealthStrip
        metrics={[arpu]}
        selectedIds={["arpu"]}
        values={{ arpu: { "2026-12": 5 } }}
        loading={false}
        monthLabel="diciembre"
        saving={false}
        onChangeSelected={vi.fn(async () => ({ ok: true as const }))}
        numberFormat={null}
        isSaved={false}
        {...extra}
      />
    </MemoryRouter>,
  );

describe("CompanyHealthStrip: rótulo de la lista sugerida", () => {
  it("con sugerencia y tarjetas muestra la línea", () => {
    renderIt();
    expect(screen.getByText(LINE)).toBeInTheDocument();
  });

  it.each([
    ["lista guardada", { isSaved: true }],
    ["solo lectura", { writeBlocked: "Tu plan está en solo lectura." }],
    ["cargando", { loading: true }],
    ["error de lectura", { kpisError: true, selectedIds: [] }],
    ["sin tarjetas", { selectedIds: [] }],
  ] as [string, Extra][])("no aparece con %s", (_n, extra) => {
    renderIt(extra);
    expect(screen.queryByText(LINE)).not.toBeInTheDocument();
  });

  it("abrir y cancelar el selector no la oculta; guardar la lista idéntica llama al guardado", () => {
    const onChangeSelected = vi.fn(async () => ({ ok: true as const }));
    renderIt({ onChangeSelected });
    fireEvent.click(screen.getByRole("button", { name: "Elegir KPIs" }));
    fireEvent.click(screen.getByText("Cancelar"));
    expect(screen.getByText(LINE)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Elegir KPIs" }));
    fireEvent.click(screen.getByText("Guardar"));
    expect(onChangeSelected).toHaveBeenCalledWith(["arpu"]);
  });
});

describe("CompanyHealthStrip: vacíos separados", () => {
  it("estado C: sin lista guardada y sin tarjetas, con un solo Elegir KPIs y sin Ir a Métricas", () => {
    renderIt({ selectedIds: [] });
    expect(screen.getByText("Todavía no has elegido KPIs para esta startup.")).toBeInTheDocument();
    expect(screen.getByText("Elige hasta 12 cifras para ver de un vistazo cómo va tu startup.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Elegir KPIs" })).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "Ir a Métricas" })).not.toBeInTheDocument();
  });

  it("estado D: lista guardada sin tarjetas, con un solo Elegir KPIs", () => {
    renderIt({ isSaved: true, selectedIds: [] });
    expect(screen.getByText("Las cifras que elegiste ya no están disponibles.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Elegir KPIs" })).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "Ir a Métricas" })).not.toBeInTheDocument();
  });

  it("en solo lectura el vacío deja el botón deshabilitado con la explicación visible", () => {
    renderIt({ selectedIds: [], writeBlocked: "Tu plan está en solo lectura." });
    expect(screen.getByRole("button", { name: "Elegir KPIs" })).toBeDisabled();
    expect(screen.getByText("Tu plan está en solo lectura.")).toBeInTheDocument();
  });
});
