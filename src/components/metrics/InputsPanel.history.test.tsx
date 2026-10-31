import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { InputsPanel } from "@/components/metrics/InputsPanel";
import type { MetricDef } from "@/lib/metrics";

const cac = { id: "cac", name: "CAC", category: "revenue", metric_type: "input", input_key: "cac", value_type: "money", unit: "USD", source: null, source_connection_id: null } as unknown as MetricDef;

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
    companyId: "c1",
    timezone: "America/Argentina/Buenos_Aires",
    memberName: (id: string | null) => (id === "u1" ? "Mario" : null),
    recordMeta: { cac: { origin: "manual", submitted_by_user_id: "u1", submitted_at: "2026-10-30T15:00:00Z" } },
    ...over,
  };
  const ui = (p: typeof props) => (
    <MemoryRouter>
      <InputsPanel {...p} />
    </MemoryRouter>
  );
  const view = render(ui(props));
  return { ...props, update: (next: Partial<typeof props>) => view.rerender(ui({ ...props, ...next })) };
}

afterEach(() => vi.restoreAllMocks());

describe("InputsPanel: origen e historial", () => {
  it("escribe una línea con el nombre y la fecha, nunca el id", () => {
    setup();
    expect(screen.getByText("Cargado a mano por Mario el 30 de octubre de 2026")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("u1");
  });

  it("si no se puede resolver el nombre dice Un miembro del equipo", () => {
    setup({ memberName: () => null });
    expect(screen.getByText("Cargado a mano por Un miembro del equipo el 30 de octubre de 2026")).toBeInTheDocument();
  });

  it("sin origen no escribe nada inventado", () => {
    setup({ recordMeta: { cac: { origin: null, submitted_by_user_id: null, submitted_at: null } } });
    expect(screen.queryByText(/Cargado a mano/)).toBeNull();
  });

  it("Ver historial abre el diálogo en un clic y pide el historial del valor", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ history: [] }), { status: 200 })));
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Ver historial de CAC de oct 2026" }));
    expect(await screen.findByText("Este valor no tiene cambios")).toBeInTheDocument();
    expect(String(spy.mock.calls[0][0])).toContain("record_id=rec-1");
  });

  it("un pedido de historial (aviso Deshacer) abre el diálogo aunque el valor ya no esté", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ history: [] }), { status: 200 })));
    const { update } = setup();
    update({ values: {}, recordIds: {}, historyRequest: { n: 1, key: "cac", recordId: "rec-9", currency: "USD" } });
    expect(await screen.findByText("Este valor no tiene cambios")).toBeInTheDocument();
  });

  it("sin companyId no ofrece historial", () => {
    setup({ companyId: null });
    expect(screen.queryByRole("button", { name: /Ver historial/ })).toBeNull();
  });
});
