import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MyOrganization } from "./MyOrganization";

const auth = vi.hoisted(() => ({
  value: { role: "user", company_id: "c1", refreshSession: vi.fn() } as Record<string, unknown>,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.value }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/useImageUpload", () => ({ useImageUpload: () => ({ upload: vi.fn(), uploading: false }) }));

const startup = vi.hoisted(() => ({
  value: { logo_url: null, vertical: null, linkedin_url: null, website_url: null } as Record<string, unknown>,
}));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => ({ startup: startup.value, refetch: vi.fn() }) }));

const org = {
  type: "company",
  id: "c1",
  name: "Maritos",
  join_code: "ABC123",
  is_owner: true,
  industry: "",
  website: "",
  target_raise_usd: null,
  cohort_number: null,
  cohort_year: null,
};

const fetchMock = vi.fn();

describe("MyOrganization", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => org });
    vi.stubGlobal("fetch", fetchMock);
    auth.value = { role: "user", company_id: "c1", refreshSession: vi.fn() };
    startup.value = { logo_url: null, vertical: null, linkedin_url: null, website_url: null };
  });
  afterEach(() => vi.unstubAllGlobals());

  it("una sola tarjeta con nombre, código y detalles, sin dos títulos 'Mi startup' y 'Startup'", async () => {
    render(<MyOrganization />);
    await screen.findByText("Maritos");
    expect(screen.getAllByRole("heading", { level: 2, name: /^Mi startup$/ })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 3, name: /Detalles de la startup/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copiar código ABC123/ })).toBeInTheDocument();
  });

  it("normaliza las etiquetas: Sitio web, Sitio web público, LinkedIn, Número de cohort", async () => {
    render(<MyOrganization />);
    await screen.findByText("Maritos");
    expect(screen.getByText("Sitio web")).toBeInTheDocument();
    expect(screen.getByText("Sitio web público")).toBeInTheDocument();
    expect(screen.getByText("LinkedIn")).toBeInTheDocument();
    expect(screen.getByText("Cohort")).toBeInTheDocument();
    expect(screen.queryByText("Website")).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /Editar detalles/ })[0]);
    expect(screen.getByLabelText("Sitio web")).toBeInTheDocument();
    expect(screen.getByLabelText("Sitio web público")).toBeInTheDocument();
    expect(screen.getByLabelText("Número de cohort")).toBeInTheDocument();
    expect(screen.getByLabelText("Año del cohort")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Nº de cohort/)).not.toBeInTheDocument();
  });

  it("los campos vacíos invitan a completarlos al dueño y abren la edición", async () => {
    render(<MyOrganization />);
    await screen.findByText("Maritos");
    const complete = screen.getAllByRole("button", { name: /^Completar / });
    expect(complete.length).toBeGreaterThanOrEqual(5);
    expect(screen.queryByText("—")).not.toBeInTheDocument();
    fireEvent.click(complete[0]);
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeInTheDocument();
  });

  it("quien no es dueño ve 'Sin completar' y ningún botón de completar", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ...org, is_owner: false }) });
    render(<MyOrganization />);
    await screen.findByText("Maritos");
    expect(screen.queryByRole("button", { name: /^Completar / })).not.toBeInTheDocument();
    expect(screen.getAllByText("Sin completar").length).toBeGreaterThanOrEqual(5);
  });

  it("los datos completos se muestran tal cual", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ...org, industry: "Fintech", cohort_number: 3, cohort_year: 2026, target_raise_usd: 500000 }),
    });
    render(<MyOrganization />);
    await screen.findByText("Fintech");
    expect(screen.getByText("#3 · 2026")).toBeInTheDocument();
  });

  it("el texto no usa guiones largos", async () => {
    const { container } = render(<MyOrganization />);
    await screen.findByText("Maritos");
    expect(container.textContent).not.toContain("—");
  });
});
