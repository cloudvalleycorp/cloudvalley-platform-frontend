import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { InputsPanel } from "@/components/metrics/InputsPanel";
import type { MetricDef } from "@/lib/metrics";

const cac = { id: "cac", name: "CAC", category: "revenue", metric_type: "input", input_key: "cac", value_type: "money", unit: "USD", source: null, source_connection_id: null } as unknown as MetricDef;

function setup(over: Partial<React.ComponentProps<typeof InputsPanel>> = {}) {
  const props = {
    inputs: [cac],
    values: { cac: 12000 },
    numberFormat: "es" as const,
    period: "2026-01",
    onSubmit: vi.fn().mockResolvedValue({ status: "saved", currencyMissing: false }),
    onInfo: vi.fn(),
    recordIds: { cac: "rec-1" },
    periodLabel: "ene 2026",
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

describe("InputsPanel: corregir y eliminar un valor cargado", () => {
  it("corregir un valor que ya existe usa la corrección con auditoría, no una carga nueva", async () => {
    const p = setup();
    fireEvent.click(screen.getByRole("button", { name: "Corregir CAC de ene 2026" }));
    const input = screen.getByLabelText("CAC");
    fireEvent.change(input, { target: { value: "12500" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(p.onCorrect).toHaveBeenCalledWith("cac", 12500, "rec-1"));
    expect(p.onSubmit).not.toHaveBeenCalled();
  });

  it("dejar el campo vacío no elimina un valor cargado", async () => {
    const p = setup();
    fireEvent.click(screen.getByRole("button", { name: "Corregir CAC de ene 2026" }));
    const input = screen.getByLabelText("CAC");
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.queryByLabelText("CAC")).toBeNull());
    expect(p.onRemove).not.toHaveBeenCalled();
    expect(p.onCorrect).not.toHaveBeenCalled();
    expect(p.onSubmit).not.toHaveBeenCalled();
  });

  it("eliminar pide confirmar y dice qué va a pasar", async () => {
    const p = setup();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar el valor de CAC de ene 2026" }));
    expect(screen.getByText(/Se elimina solo este valor/)).toBeTruthy();
    expect(p.onRemove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Eliminar valor" }));
    await waitFor(() => expect(p.onRemove).toHaveBeenCalledWith("cac"));
  });

  it("un valor que nunca se cargó no ofrece eliminar y se carga como siempre", async () => {
    const p = setup({ values: {}, recordIds: {}, baseCurrency: "USD" });
    expect(screen.queryByRole("button", { name: /Eliminar el valor/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cargar CAC de ene 2026" }));
    const input = screen.getByLabelText("CAC");
    fireEvent.change(input, { target: { value: "900" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(p.onSubmit).toHaveBeenCalledWith("cac", "900", "USD", "2026-01"));
    expect(p.onCorrect).not.toHaveBeenCalled();
  });

  it("quien no es dueño no ve el botón de eliminar", () => {
    setup({ onRemove: undefined, onCorrect: undefined });
    expect(screen.queryByRole("button", { name: /Eliminar el valor/ })).toBeNull();
  });
});
