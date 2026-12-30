import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { render, screen } from "@testing-library/react";
import { useFinancialMetrics } from "@/hooks/useFinancialMetrics";
import { InputsPanel } from "@/components/metrics/InputsPanel";
import type { MetricDef } from "@/lib/metrics";

afterEach(() => vi.unstubAllGlobals());

// El fondo (investor) recibe list-records sin record_meta ni origin (Ruling 10): la pantalla no puede inventar una marca.
describe("el fondo no ve marca de origen de la carga", () => {
  it("sin record_meta del servidor el hook deja el origen vacío y el panel no escribe ninguna línea", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body, clone() { return this; } });
      if (url.includes("list-metrics")) return json({ metrics: [{ metric_id: "m1", name: "CAC", category: "revenue", metric_type: "input", input_key: "cac", value_type: "money", active: true }] });
      if (url.includes("list-records")) return json({ records: [{ period: "2026-01", values: { cac: 1000 } }], record_ids: {} });
      if (url.includes("list-metric-privacy")) return json({ privacy: [] });
      return json({ logs: [] });
    }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useFinancialMetrics("c1", { from: "2026-01", to: "2026-01" }), { wrapper });
    await waitFor(() => expect(result.current.metrics.length).toBe(1));
    expect(result.current.recordMeta).toEqual({});
    expect(result.current.recordMetaByCurrency).toEqual({});

    const cac = { id: "cac", name: "CAC", category: "revenue", metric_type: "input", input_key: "cac", value_type: "money", unit: "USD", source: null, source_connection_id: null } as unknown as MetricDef;
    render(
      <MemoryRouter>
        <InputsPanel inputs={[cac]} values={{ cac: 1000 }} numberFormat="es" period="2026-01" onSubmit={vi.fn()} onInfo={vi.fn()} recordMeta={result.current.recordMeta["2026-01"]} />
      </MemoryRouter>,
    );
    expect(document.body.textContent).not.toMatch(/Cargado (a mano|con IA)/);
  });
});
