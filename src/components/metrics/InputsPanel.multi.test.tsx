import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import { InputsPanel } from "@/components/metrics/InputsPanel";
import type { MetricDef } from "@/lib/metrics";

const cac = { id: "cac", name: "CAC", category: "revenue", metric_type: "input", input_key: "cac", value_type: "money", unit: "USD", source: null, source_connection_id: null } as unknown as MetricDef;

function setup(over: Partial<React.ComponentProps<typeof InputsPanel>> = {}) {
  const props = {
    inputs: [cac],
    values: {},
    numberFormat: "es" as const,
    period: "2026-10",
    onSubmit: vi.fn(),
    onInfo: vi.fn(),
    valuesByCurrency: { cac: { ARS: 1234.56, USD: 500 } },
    recordIdsByCurrency: { cac: { ARS: "rec-ars", USD: "rec-usd" } },
    periodLabel: "oct 2026",
    companyId: "c1",
    timezone: null,
    memberName: () => null,
    calculatedUsing: () => ["LTV/CAC"],
    onCorrect: vi.fn().mockResolvedValue(true),
    onRemove: vi.fn().mockResolvedValue(true),
    ...over,
  };
  render(
    <MemoryRouter>
      <InputsPanel {...props} />
    </MemoryRouter>
  );
  return props;
}

afterEach(() => vi.restoreAllMocks());

describe("InputsPanel: una fila con varias monedas en el mismo mes (H-2)", () => {
  it("una sublínea por moneda, cada una con su valor, sin sumar ni elegir", () => {
    setup();
    const items = within(screen.getByRole("list", { name: /por moneda/ })).getAllByRole("listitem");
    expect(within(items[0]).getByText("ARS 1.234,56")).toBeInTheDocument();
    expect(within(items[1]).getByText("USD 500")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Todavía no se puede corregir desde acá/);
  });

  it("Corregir usa el id de esa moneda y manda la moneda", async () => {
    const p = setup();
    fireEvent.click(screen.getByRole("button", { name: "Corregir CAC de oct 2026 en USD" }));
    const input = screen.getByRole("textbox", { name: "CAC" });
    fireEvent.change(input, { target: { value: "600" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(p.onCorrect).toHaveBeenCalledWith("cac", 600, "rec-usd", "USD"));
  });

  it("Eliminar confirma y usa el id de esa moneda", async () => {
    const p = setup();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar el valor de CAC de oct 2026 en ARS" }));
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar valor" }));
    await waitFor(() => expect(p.onRemove).toHaveBeenCalledWith("cac", "rec-ars", "ARS"));
  });

  it("Ver historial pide el historial del id de esa moneda", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ history: [] }), { status: 200 })));
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Ver historial de CAC de oct 2026 en ARS" }));
    expect(await screen.findByText("Este valor no tiene cambios")).toBeInTheDocument();
    expect(String(spy.mock.calls[0][0])).toContain("record_id=rec-ars");
  });

  it("un miembro no dueño no corrige ni elimina (D39), pero ve el historial", () => {
    setup({ onCorrect: undefined, onRemove: undefined });
    expect(screen.queryByRole("button", { name: /^Corregir/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Eliminar/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: /Ver historial/ })).toHaveLength(2);
    expect(screen.getByText(/Solo el dueño de la startup puede corregirlo/)).toBeInTheDocument();
  });

  it("sin ids por moneda no promete acciones que no existen", () => {
    setup({ recordIdsByCurrency: undefined });
    expect(screen.queryByRole("button", { name: /Corregir|Ver historial|Eliminar/ })).toBeNull();
  });

  it("la moneda 'none' se corrige como sin moneda", async () => {
    const p = setup({ valuesByCurrency: { cac: { none: 5, USD: 1 } }, recordIdsByCurrency: { cac: { none: "rec-n", USD: "rec-u" } } });
    fireEvent.click(screen.getByRole("button", { name: "Corregir CAC de oct 2026 en sin moneda" }));
    fireEvent.change(screen.getByRole("textbox", { name: "CAC" }), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(p.onCorrect).toHaveBeenCalledWith("cac", 7, "rec-n", null));
  });
});

describe("InputsPanel: decimales significativos (H-3)", () => {
  it("1,234 en ARS no se redondea a 1,23", () => {
    setup({ valuesByCurrency: undefined, recordIdsByCurrency: undefined, values: { cac: 1.234 }, currencies: { cac: "ARS" }, recordIds: { cac: "r1" } });
    expect(screen.getByText("ARS 1,234")).toBeInTheDocument();
  });
});
