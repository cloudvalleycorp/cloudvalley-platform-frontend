import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { InputsPanel } from "@/components/metrics/InputsPanel";
import type { MetricDef } from "@/lib/metrics";

const cac = { id: "cac", name: "CAC", category: "revenue", metric_type: "input", input_key: "cac", value_type: "money", unit: "USD", source: null, source_connection_id: null } as unknown as MetricDef;
const names: Record<string, string> = { u1: "Mario", u2: "Ana" };

function setup(over: Partial<React.ComponentProps<typeof InputsPanel>> = {}) {
  const props = {
    inputs: [cac],
    values: { cac: 1000 },
    numberFormat: "es" as const,
    period: "2026-10",
    onSubmit: vi.fn(),
    onInfo: vi.fn(),
    recordIds: { cac: "rec-1" },
    currencies: { cac: "USD" },
    periodLabel: "oct 2026",
    timezone: "America/Argentina/Buenos_Aires",
    memberName: (id: string | null) => (id ? names[id] ?? null : null),
    recordMeta: { cac: { origin: "manual", submitted_by_user_id: "u1", submitted_at: "2026-10-30T15:00:00Z", edited_by_user_id: "u2", edited_at: "2026-11-02T15:00:00Z" } },
    ...over,
  };
  render(
    <MemoryRouter>
      <InputsPanel {...props} />
    </MemoryRouter>,
  );
  return props;
}

describe("InputsPanel: miembros con permiso (M17, D70)", () => {
  it("escribe 'Corregido por {nombre} el {fecha}' y nunca el id", () => {
    setup();
    expect(screen.getByText("Corregido por Ana el 2 de noviembre de 2026")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("u2");
  });

  it("sin corrección no escribe nada", () => {
    setup({ recordMeta: { cac: { origin: "manual", submitted_by_user_id: "u1", submitted_at: "2026-10-30T15:00:00Z" } } });
    expect(screen.queryByText(/Corregido por/)).toBeNull();
  });

  it("sin permiso no hay botón Corregir ni Eliminar y se explica quién lo gestiona", () => {
    setup({ onCorrect: undefined, onRemove: undefined });
    expect(screen.queryByRole("button", { name: /Corregir/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Eliminar/ })).toBeNull();
    expect(screen.getByText("Esto lo gestiona quien administra tu startup.")).toBeInTheDocument();
  });

  it("corregir un valor de otra persona pide el motivo y no guarda sin él", async () => {
    const onCorrect = vi.fn().mockResolvedValue(true);
    setup({ onCorrect, currentUserId: "u3", askReasonForOthers: true });
    fireEvent.click(screen.getByRole("button", { name: "Corregir CAC de oct 2026" }));
    fireEvent.change(screen.getByRole("textbox", { name: /CAC/ }), { target: { value: "1200" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Cuéntanos el motivo de la corrección para poder guardarla.")).toBeInTheDocument();
    expect(onCorrect).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Motivo de la corrección/), { target: { value: "Error de tipeo" } });
    fireEvent.click(screen.getByRole("button", { name: /Guardar|Reintentar/ }));
    await waitFor(() => expect(onCorrect).toHaveBeenCalledWith("cac", 1200, "rec-1", undefined, "Error de tipeo"));
  });

  it("al volver a abrir Corregir el motivo anterior no queda precargado (D-05)", async () => {
    const onCorrect = vi.fn().mockResolvedValue(true);
    setup({ onCorrect, currentUserId: "u3", askReasonForOthers: true });
    fireEvent.click(screen.getByRole("button", { name: "Corregir CAC de oct 2026" }));
    fireEvent.change(screen.getByRole("textbox", { name: /CAC/ }), { target: { value: "1200" } });
    fireEvent.change(screen.getByLabelText(/Motivo de la corrección/), { target: { value: "Error de tipeo" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(onCorrect).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByRole("button", { name: "Corregir CAC de oct 2026" }));
    expect((screen.getByLabelText(/Motivo de la corrección/) as HTMLInputElement).value).toBe("");
  });

  it("un valor propio no pide motivo", async () => {
    const onCorrect = vi.fn().mockResolvedValue(true);
    setup({ onCorrect, currentUserId: "u1", askReasonForOthers: true });
    fireEvent.click(screen.getByRole("button", { name: "Corregir CAC de oct 2026" }));
    expect(screen.queryByLabelText(/Motivo de la corrección/)).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: /CAC/ }), { target: { value: "1200" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(onCorrect).toHaveBeenCalledWith("cac", 1200, "rec-1"));
  });
});

describe("InputsPanel: el borrador de Corregir usa el formato de la startup", () => {
  it("es: 2.700,25 y no 2700,25", () => {
    setup({ values: { cac: 2700.25 }, onCorrect: vi.fn().mockResolvedValue(true) });
    fireEvent.click(screen.getByRole("button", { name: "Corregir CAC de oct 2026" }));
    expect((screen.getByRole("textbox", { name: /CAC/ }) as HTMLInputElement).value).toBe("2.700,25");
  });
  it("en: 2,700.25", () => {
    setup({ values: { cac: 2700.25 }, numberFormat: "en", onCorrect: vi.fn().mockResolvedValue(true) });
    fireEvent.click(screen.getByRole("button", { name: "Corregir CAC de oct 2026" }));
    expect((screen.getByRole("textbox", { name: /CAC/ }) as HTMLInputElement).value).toBe("2,700.25");
  });
  it("sin formato configurado no agrega separadores de miles", () => {
    setup({ values: { cac: 2700.25 }, numberFormat: null, onCorrect: vi.fn().mockResolvedValue(true) });
    fireEvent.click(screen.getByRole("button", { name: "Corregir CAC de oct 2026" }));
    expect((screen.getByRole("textbox", { name: /CAC/ }) as HTMLInputElement).value).toBe("2700,25");
  });
});
