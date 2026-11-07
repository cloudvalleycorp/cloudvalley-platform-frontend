import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { InputsPanel } from "@/components/metrics/InputsPanel";
import type { MetricDef } from "@/lib/metrics";

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));

const cac = { id: "cac", name: "CAC", category: "revenue", metric_type: "input", input_key: "cac", value_type: "money", unit: "USD", source: null, source_connection_id: null } as unknown as MetricDef;

function Where() {
  const l = useLocation();
  return <output data-testid="url">{l.pathname + l.search}</output>;
}

function setup(url: string) {
  vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ history: [] }), { status: 200 })));
  render(
    <MemoryRouter initialEntries={[url]}>
      <Where />
      <InputsPanel
        inputs={[cac]}
        values={{ cac: 1000 }}
        numberFormat="es"
        period="2026-10"
        onSubmit={vi.fn()}
        onInfo={vi.fn()}
        recordIds={{ cac: "rec-1" }}
        currencies={{ cac: "USD" }}
        periodLabel="oct 2026"
        companyId="c1"
        timezone="America/Argentina/Buenos_Aires"
        memberName={() => null}
      />
    </MemoryRouter>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe("InputsPanel: el historial de un valor vive en ?historial= (M32, regla 3)", () => {
  it("abre el historial desde el enlace", async () => {
    setup("/metrics?tab=explorer&historial=rec-1");
    expect(await screen.findByText("Este valor no tiene cambios")).toBeInTheDocument();
  });

  it("abrirlo escribe ?historial= en la URL", async () => {
    setup("/metrics?tab=explorer");
    fireEvent.click(screen.getByRole("button", { name: "Ver historial de CAC de oct 2026" }));
    expect(screen.getByTestId("url")).toHaveTextContent("historial=rec-1");
    expect(await screen.findByText("Este valor no tiene cambios")).toBeInTheDocument();
  });

  it("un valor inexistente se limpia de la URL y no deja el diálogo abierto", async () => {
    setup("/metrics?tab=explorer&historial=otro");
    await waitFor(() => expect(screen.getByTestId("url")).not.toHaveTextContent("historial"));
    expect(screen.queryByText("Este valor no tiene cambios")).toBeNull();
  });
});
