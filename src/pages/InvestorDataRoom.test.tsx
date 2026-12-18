import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import InvestorDataRoom from "@/pages/InvestorDataRoom";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "investor", fund_id: "f1", isOrgViewer: true, fund_name: "F", portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], user_id: "u1" }),
}));
vi.mock("@/hooks/useUnauthorizedRedirect", () => ({ useUnauthorizedRedirect: () => {} }));
vi.mock("@/hooks/useDocumentViewTracking", () => ({ useDocumentViewTracking: () => ({ trackOpen: vi.fn() }) }));
vi.mock("@/hooks/useSegmentFilter", () => ({ useSegmentFilter: () => ({ segments: [], selectedSegmentId: null, setSelectedSegmentId: vi.fn() }) }));
vi.mock("@/hooks/useSharedDocuments", () => ({
  usePortfolioDocuments: () => ({
    documents: [{ id: "d1", name: "Balance", company_id: "c1", company_name: "Acme", created_at: "2026-12-11T12:00:00Z", file_url: "https://x.example/a.pdf", folder_id: null }],
    loading: false,
    isError: false,
    errorStatus: null,
    retry: vi.fn(),
  }),
}));

describe("InvestorDataRoom: búsqueda (INV-39)", () => {
  it("el placeholder es corto", () => {
    render(<MemoryRouter><InvestorDataRoom /></MemoryRouter>);
    expect(screen.getByPlaceholderText("Documento o startup")).toBeInTheDocument();
  });

  it("Quitar búsqueda devuelve el foco al buscador", () => {
    render(<MemoryRouter><InvestorDataRoom /></MemoryRouter>);
    const input = screen.getByLabelText("Buscar documento");
    fireEvent.change(input, { target: { value: "zzzz" } });
    fireEvent.click(screen.getByRole("button", { name: "Quitar búsqueda" }));
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
  });
});
