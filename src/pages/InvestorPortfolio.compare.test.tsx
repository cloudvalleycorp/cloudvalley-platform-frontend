import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorPortfolio from "@/pages/InvestorPortfolio";
import { lastCompletePeriod } from "@/lib/variation";

const closed = lastCompletePeriod();
const current = (() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
})();

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u" }, loading: false, role: "investor", isOrgViewer: true, fund_id: "f1", email: "a@b.c",
    portfolio_company_ids: ["c1", "c2", "c3"], portfolio_company_names: ["A", "B", "C"],
    portfolio_companies: [
      { company_id: "c1", name: "A", logo_url: null }, { company_id: "c2", name: "B", logo_url: null }, { company_id: "c3", name: "C", logo_url: null },
    ],
  }),
}));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useMetricRequirements", () => ({
  useMetricRequirements: () => ({
    requirements: [{ requirement_id: "r1", name: "MRR", mandatory: true, metric_class: "standard", value_type: "number", periodicity: "monthly", unit: "USD", target_startup_ids: ["c1", "c2"] }],
  }),
}));
vi.mock("@/hooks/useMetricRequirementCoverage", () => ({
  useMetricRequirementCoverage: () => ({
    coverage: [{ requirement_id: "r1", mandatory: true, target_count: 2, linked_count: 2, ok_count: 1, pending_count: 0, no_data_count: 1, not_applicable_count: 0, error_count: 0, unfulfilled_count: 0, last_updated_period: null }],
  }),
}));
vi.mock("@/components/investor/PortfolioMetricBarChart", async (orig) => {
  const real = await orig<typeof import("@/components/investor/PortfolioMetricBarChart")>();
  return { ...real, PortfolioMetricBarChart: () => <div data-testid="chart" /> };
});
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: (c: unknown[]) => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn(), filteredCompanies: c }),
}));
vi.mock("@/hooks/usePortfolioMetricsDashboard", () => ({
  usePortfolioMetricsDashboard: () => ({
    rows: [], periods: [closed, current], portfolioAggregates: {}, loading: false, forbidden: false, rateLimited: false,
  }),
}));

function renderCompare() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/portfolio?mode=compare"]}>
        <InvestorPortfolio />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Portfolio > Comparar", () => {
  it("INV-32: el denominador aclara cuántas startups del portfolio no tienen el requisito", () => {
    renderCompare();
    expect(screen.getByText(/1\/2 al día \(1 no exigido\)/)).toBeInTheDocument();
  });

  it("INV-33: en Evolución el mes en curso lleva el rótulo parcial y el mes cerrado no", () => {
    renderCompare();
    fireEvent.click(screen.getByRole("radio", { name: "Evolución" }));
    const headers = screen.getAllByRole("columnheader");
    const partial = headers.filter((h) => within(h).queryByText("parcial"));
    expect(partial).toHaveLength(1);
    expect(headers.indexOf(partial[0])).toBe(headers.length - 1);
  });

  it("INV-33: todos los encabezados de período comparten alineación vertical, el parcial no queda más arriba", () => {
    renderCompare();
    fireEvent.click(screen.getByRole("radio", { name: "Evolución" }));
    const headers = screen.getAllByRole("columnheader");
    expect(headers.length).toBeGreaterThan(1);
    headers.forEach((h) => expect(h).toHaveClass("align-top"));
  });
});
