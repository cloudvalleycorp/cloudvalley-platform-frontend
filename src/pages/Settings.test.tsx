import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Settings from "@/pages/Settings";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "user", company_id: "c1", fund_id: null }) }));
vi.mock("@/hooks/useFinancialMetrics", () => ({ useFinancialMetrics: () => ({ metrics: [], privacy: {} }) }));
vi.mock("@/components/IntegrationsSection", () => ({ IntegrationsSection: () => null }));
vi.mock("@/components/MyOrganization", () => ({ MyOrganization: () => null }));
vi.mock("@/components/OrganizationSection", () => ({ OrganizationSection: () => null }));
vi.mock("@/components/ProfileSection", () => ({ ProfileSection: () => null }));
vi.mock("@/components/settings/RegionalSettingsSection", () => ({ RegionalSettingsSection: () => null }));
const docs = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/useDocuments", () => ({ useDocuments: () => docs.v }));

function LoginProbe() {
  const loc = useLocation();
  return <div>login:{loc.pathname + loc.search}</div>;
}
const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/settings"]}>
      <Routes>
        <Route path="/settings" element={<Settings />} />
        <Route path="/login" element={<LoginProbe />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  docs.v = { documents: [], isError: false, errorStatus: null, retry: vi.fn() };
});

describe("Settings: privacidad de documentos", () => {
  it("si fallan los documentos avisa con Reintentar y no muestra '0 privados'", () => {
    docs.v = { ...docs.v, isError: true, errorStatus: 500 };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar los documentos");
    expect(screen.queryByText(/privados/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(docs.v.retry).toHaveBeenCalledTimes(1);
  });

  it("con un 403 dice que falta permiso", () => {
    docs.v = { ...docs.v, isError: true, errorStatus: 403 };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Tu usuario no tiene permiso");
  });

  it("con un 401 va a login con el destino", () => {
    docs.v = { ...docs.v, isError: true, errorStatus: 401 };
    renderPage();
    expect(screen.getByText(/login:\/login\?next=%2Fsettings/)).toBeInTheDocument();
  });

  it("sin errores muestra los conteos reales", () => {
    docs.v = { ...docs.v, documents: [{ is_public: true }, { is_public: false }] };
    renderPage();
    expect(screen.getByText(/privados/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
