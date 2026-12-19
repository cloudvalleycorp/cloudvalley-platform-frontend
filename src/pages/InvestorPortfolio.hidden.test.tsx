import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorPortfolio from "@/pages/InvestorPortfolio";
import { portfolioBarData } from "@/components/investor/portfolioBarData";
import { lastCompletePeriod } from "@/lib/variation";

// S-D4: una celda que la startup ocultó (compliance_status "hidden") se muestra como "No visible" en todas las vistas
// y en el CSV; su valor nunca se lee, aunque el servidor lo mandara.
const SENTINEL = 424242;
const SENTINEL_RE = /424[.,\s]?242/;
const PREV = "2026-01";
const period = lastCompletePeriod();

const dash = vi.hoisted(() => ({ rows: [] as unknown[], periods: [] as string[] }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u" }, loading: false, role: "investor", isOrgViewer: true, fund_id: "f1", email: "a@b.c",
    portfolio_company_ids: ["c1", "c2"], portfolio_company_names: ["Acme", "Beta"], portfolio_companies: [{ company_id: "c1", name: "Acme", logo_url: null }, { company_id: "c2", name: "Beta", logo_url: null }],
  }),
}));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useMetricRequirements", () => ({
  useMetricRequirements: () => ({ requirements: [{ requirement_id: "r1", name: "MRR", mandatory: true, metric_class: "standard", value_type: "number", periodicity: "monthly", target_startup_ids: [] }] }),
}));
vi.mock("@/hooks/useMetricRequirementCoverage", () => ({ useMetricRequirementCoverage: () => ({ coverage: [] }) }));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: (c: unknown[]) => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn(), filteredCompanies: c }),
}));
vi.mock("@/hooks/usePortfolioMetricsDashboard", () => ({
  usePortfolioMetricsDashboard: () => ({ rows: dash.rows, periods: dash.periods, portfolioAggregates: {}, loading: false, forbidden: false, rateLimited: false }),
}));
// recharts no dibuja en jsdom: el gráfico se reemplaza por una lista con lo que recibiría.
vi.mock("@/components/investor/PortfolioMetricBarChart", async (orig) => {
  const real = await orig<typeof import("@/components/investor/PortfolioMetricBarChart")>();
  return {
    ...real,
    PortfolioMetricBarChart: ({ rows }: { rows: { name: string; value: number | null; status: string }[] }) => (
      <ul data-testid="chart">{rows.map((r) => <li key={r.name}>{`${r.name}|${r.value === null ? "null" : r.value}|${r.status}`}</li>)}</ul>
    ),
  };
});

const hiddenRow = (periods: string[]) => ({
  company_id: "c1", company_name: "Acme", origin: "requirement", requirement_id: "r1", metric_id: null,
  values: Object.fromEntries(periods.map((p) => [p, SENTINEL])),
  compliance_status: Object.fromEntries(periods.map((p) => [p, "hidden"])),
  live: false,
});

// Comparar necesita 2 startups a la vista (INV-18): el fondo del test tiene Acme y Beta, las dos con la celda oculta.
const bothHidden = (periods: string[], over: Record<string, unknown> = {}) => [
  { ...hiddenRow(periods), ...over },
  { ...hiddenRow(periods), company_id: "c2", company_name: "Beta", ...over },
];

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <InvestorPortfolio />
      </MemoryRouter>
    </QueryClientProvider>,
  );

let csv: string | null = null;
beforeEach(() => {
  csv = null;
  dash.rows = bothHidden([PREV, period]);
  dash.periods = [PREV, period];
  // El CSV se arma en memoria: se captura el texto que se pasa al Blob.
  const RealBlob = Blob;
  vi.stubGlobal("Blob", class extends RealBlob {
    constructor(parts: BlobPart[], opts?: BlobPropertyBag) {
      super(parts, opts);
      csv = parts.map(String).join("");
    }
  });
  vi.stubGlobal("URL", Object.assign(Object.create(URL), { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Portfolio: celdas ocultas por la startup (S-D4)", () => {
  it("el CSV dice 'No visible' y no lleva el valor", () => {
    renderAt("/portfolio");
    fireEvent.click(screen.getByRole("button", { name: /Exportar CSV/ }));
    expect(csv).not.toBeNull();
    expect(csv).toContain('"No visible"');
    expect(csv).not.toMatch(SENTINEL_RE);
    expect(document.body.textContent).not.toMatch(SENTINEL_RE);
  });

  it("el gráfico recibe la celda sin valor y con estado oculto", () => {
    renderAt("/portfolio?mode=compare");
    const chart = screen.getByTestId("chart");
    expect(chart.textContent).toBe("Acme|null|hiddenBeta|null|hidden");
    expect(document.body.textContent).not.toMatch(SENTINEL_RE);
  });

  it("el gráfico rotula la barra oculta como 'No visible', no 'Sin datos'", () => {
    const req = { requirement_id: "r1", name: "MRR", value_type: "number" } as unknown as Parameters<typeof portfolioBarData>[1];
    const data = portfolioBarData([{ name: "Acme", value: SENTINEL, status: "hidden" }], req);
    expect(data[0]).toMatchObject({ value: null, label: "No visible" });
    expect(JSON.stringify(data)).not.toMatch(SENTINEL_RE);
  });

  it("la tendencia muestra 'No visible' en cada período, sin el valor", () => {
    renderAt("/portfolio?mode=compare");
    fireEvent.click(screen.getByRole("radio", { name: "Evolución" }));
    expect(screen.getAllByText("No visible")).toHaveLength(4);
    expect(screen.queryByText("Sin dato")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(SENTINEL_RE);
  });

  it("la tendencia rotula un faltante como 'Sin dato' (igual que el catálogo y el gráfico), no 'Sin reportar'", () => {
    dash.rows = bothHidden([PREV, period], { values: { [PREV]: 5 }, compliance_status: {} });
    renderAt("/portfolio?mode=compare");
    fireEvent.click(screen.getByRole("radio", { name: "Evolución" }));
    expect(screen.getAllByText("Sin dato")).toHaveLength(2);
    expect(screen.queryByText("Sin reportar")).not.toBeInTheDocument();
  });
});
