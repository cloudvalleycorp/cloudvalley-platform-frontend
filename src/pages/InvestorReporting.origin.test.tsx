import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import InvestorReporting from "@/pages/InvestorReporting";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "investor", fund_id: "f1", portfolio_company_ids: ["c1", "c2"], portfolio_company_names: ["Acme", "Beta"], email: "a@b.c" }),
}));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: () => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn(), filteredCompanies: [{ id: "c1", name: "Acme" }, { id: "c2", name: "Beta" }] }),
}));
vi.mock("@/hooks/useReportingStatus", () => ({
  useReportingStatus: () => ({
    rows: [{ company_id: "c1", status: "needs_review", updated_at: null }, { company_id: "c2", status: "up_to_date", updated_at: "2026-11-05T10:00:00Z" }],
    loading: false, isError: false, errorStatus: null, reload: vi.fn(),
  }),
}));

function Ficha() {
  const l = useLocation();
  return <p data-testid="ficha">{`${l.pathname}${l.search}|${JSON.stringify(l.state)}`}</p>;
}

describe("InvestorReporting: copy y origen", () => {
  it("promete solo lo que muestra y rotula 'Sin update' cuando no hay fecha", () => {
    render(<MemoryRouter initialEntries={["/reporting"]}><InvestorReporting /></MemoryRouter>);
    expect(screen.getByText("Quién reportó y quién no")).toBeInTheDocument();
    expect(screen.queryByText(/qué falta/i)).not.toBeInTheDocument();
    expect(screen.getByText("Sin update", { selector: "span.tabular-nums" })).toBeInTheDocument();
    expect(screen.queryByText("Sin dato")).not.toBeInTheDocument();
  });

  it("abrir una startup lleva el origen y sus filtros a la ficha", () => {
    render(
      <MemoryRouter initialEntries={["/reporting?segmento=s1"]}>
        <Routes>
          <Route path="/reporting" element={<InvestorReporting />} />
          <Route path="/companies/:id" element={<Ficha />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Acme" }));
    expect(screen.getByTestId("ficha").textContent).toBe('/companies/c1?tab=updates|{"from":"/reporting?segmento=s1"}');
  });
});
