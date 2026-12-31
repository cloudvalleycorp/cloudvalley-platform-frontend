import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MyOrganization } from "./MyOrganization";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "user", company_id: "c1", refreshSession: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/useImageUpload", () => ({ useImageUpload: () => ({ upload: vi.fn(), uploading: false }) }));
vi.mock("@/hooks/useStartup", () => ({
  useStartup: () => ({ startup: { logo_url: null, vertical: null, linkedin_url: null, website_url: null, stage: "seed", business_model: "SaaS B2B" }, refetch: vi.fn() }),
}));

const org = { type: "company", id: "c1", name: "Maritos", join_code: "ABC123", is_owner: true, industry: "Fintech", website: "", target_raise_usd: null, cohort_number: null, cohort_year: null };
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => org });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("Mi startup: etapa y modelo de negocio (D76, D96)", () => {
  it("el dueño ve la etapa y el modelo que cargó", async () => {
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    expect(await screen.findByText("Seed")).toBeInTheDocument();
    expect(screen.getByText("SaaS B2B")).toBeInTheDocument();
  });

  it("al editar manda stage y business_model con el valor actual y los cambios", async () => {
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    await screen.findByText("Maritos");
    fireEvent.click(screen.getAllByRole("button", { name: /Editar detalles/ })[0]);
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Modelo de negocio" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("option", { name: "Marketplace" }));
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Etapa" }), { key: "Enter" });
    fireEvent.click(screen.getByRole("option", { name: "Serie A" }));
    fetchMock.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === "PATCH")).toBe(true));
    const patch = fetchMock.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === "PATCH")!;
    expect(JSON.parse(String((patch[1] as RequestInit).body))).toMatchObject({ company_id: "c1", stage: "series_a", business_model: "marketplace" });
  });

  it("el modelo es una lista cerrada y conserva un valor anterior escrito a mano hasta que se elija otro", async () => {
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    await screen.findByText("Maritos");
    fireEvent.click(screen.getAllByRole("button", { name: /Editar detalles/ })[0]);
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Modelo de negocio" }), { key: "Enter" });
    expect(screen.getByRole("option", { name: "SaaS B2B" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Marketplace" })).toBeInTheDocument();
  });
});

describe("Mi startup: 403 rename_by_admin_only", () => {
  it("bloquea el nombre con su explicación y no muestra un error de guardado", async () => {
    const { toast } = await import("sonner");
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    await screen.findByText("Maritos");
    fireEvent.click(screen.getByRole("button", { name: "Editar nombre" }));
    fireEvent.change(screen.getByLabelText("Nombre de la startup"), { target: { value: "Otro nombre" } });
    fetchMock.mockImplementation(async (_u: unknown, init?: RequestInit) =>
      init?.method === "PATCH"
        ? new Response(JSON.stringify({ error: "x", code: "rename_by_admin_only" }), { status: 403 })
        : { ok: true, status: 200, json: async () => org },
    );
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByTestId("name-locked")).toHaveTextContent("El nombre lo cambia el equipo de CloudValley");
    expect(screen.queryByRole("button", { name: "Editar nombre" })).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.getByText("Maritos")).toBeInTheDocument();
  });
});
