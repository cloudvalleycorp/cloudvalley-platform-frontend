import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import InvestorReporting from "@/pages/InvestorReporting";
import { REPORTING_STATUS_LABELS } from "@/lib/portfolioIntelligence";

const hook = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "investor", fund_id: "f1", portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], email: "a@b.c" }),
}));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: () => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn(), filteredCompanies: [{ id: "c1", name: "Acme" }] }),
}));
vi.mock("@/hooks/useReportingStatus", () => ({
  useReportingStatus: (period: string) => {
    hook.calls.push(period);
    return { rows: [{ company_id: "c1", status: "needs_review", updated_at: null }], loading: false, isError: false, errorStatus: null, reload: vi.fn() };
  },
}));

const renderPage = () => render(<MemoryRouter><InvestorReporting /></MemoryRouter>);

beforeEach(() => { hook.calls = []; vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => vi.useRealTimers());

describe("InvestorReporting: rótulos y período", () => {
  it("rótulos nuevos del estado de lectura", () => {
    expect(REPORTING_STATUS_LABELS.up_to_date).toBe("Leído");
    expect(REPORTING_STATUS_LABELS.needs_review).toBe("Sin leer");
    expect(REPORTING_STATUS_LABELS.missing_data).toBe("Sin update");
    expect(REPORTING_STATUS_LABELS.new_update).toBe("Nuevo update");
    expect(REPORTING_STATUS_LABELS.awaiting_update).toBe("Esperando update");
  });

  it("pide el último mes completo, no el mes en curso, y muestra la línea de apoyo y el rótulo", () => {
    vi.setSystemTime(new Date(2026, 11, 11));
    renderPage();
    expect(hook.calls[0]).toBe("2026-11");
    expect(screen.getByText(/Leído: alguien de tu fondo recorrió el Update completo/)).toBeInTheDocument();
    expect(screen.getByText("Sin leer", { selector: "span, div, p" })).toBeInTheDocument();
  });

  it("en enero pide diciembre del año anterior", () => {
    vi.setSystemTime(new Date(2026, 0, 15));
    renderPage();
    expect(hook.calls[0]).toBe("2025-12");
  });
});
