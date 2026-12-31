import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MyOrganization } from "./MyOrganization";

const auth = vi.hoisted(() => ({ v: { role: "user", company_id: "c1", refreshSession: vi.fn() } as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/useImageUpload", () => ({ useImageUpload: () => ({ upload: vi.fn(), uploading: false }) }));
vi.mock("@/hooks/useStartup", () => ({
  useStartup: () => ({ startup: { logo_url: null, vertical: "Fintech", linkedin_url: null, website_url: "https://maritos.com", stage: "seed", business_model: "SaaS" }, refetch: vi.fn() }),
}));

const org = { type: "company", id: "c1", name: "Maritos", join_code: "ABC123", is_owner: true, industry: "", website: "", target_raise_usd: null, cohort_number: null, cohort_year: null, description: "Texto actual" };
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => org });
  vi.stubGlobal("fetch", fetchMock);
  auth.v = { role: "user", company_id: "c1", refreshSession: vi.fn() };
});
afterEach(() => vi.unstubAllGlobals());

const edit = async () => {
  render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
  await screen.findByText("Maritos");
  fireEvent.click(screen.getAllByRole("button", { name: /Editar detalles/ })[0]);
  return screen.getByLabelText("Descripción") as HTMLTextAreaElement;
};
const patches = () => fetchMock.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === "PATCH");

describe("Mi startup: descripción (D98 fase 1)", () => {
  it("muestra la descripción actual, el contador y el aviso de quién la ve", async () => {
    const box = await edit();
    expect(box.value).toBe("Texto actual");
    expect(box).toHaveAttribute("maxlength", "1000");
    expect(screen.getByText("12 de 1000 caracteres")).toBeInTheDocument();
    expect(screen.getByText("La ven todos los fondos con los que esté conectada la startup.")).toBeInTheDocument();
  });

  it("el contador cuenta lo escrito", async () => {
    const box = await edit();
    fireEvent.change(box, { target: { value: "a".repeat(1000) } });
    expect(screen.getByText("1000 de 1000 caracteres")).toBeInTheDocument();
  });

  it("la vista previa muestra lo editado, sin guardarlo, y repite el aviso", async () => {
    const box = await edit();
    fireEvent.change(box, { target: { value: "Nueva descripción de prueba" } });
    fireEvent.click(screen.getByRole("button", { name: "Ver cómo lo ve un fondo" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Nueva descripción de prueba")).toBeInTheDocument();
    expect(within(dialog).getByText("Maritos")).toBeInTheDocument();
    expect(within(dialog).getByText(/Todavía no está guardado/)).toBeInTheDocument();
    expect(within(dialog).getByText("La ven todos los fondos con los que esté conectada la startup.")).toBeInTheDocument();
    expect(patches()).toHaveLength(0);
  });

  it("guarda la descripción cuando cambió y no la manda si no cambió", async () => {
    const box = await edit();
    fireEvent.change(box, { target: { value: "Otra descripción" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(JSON.parse(String((patches()[0][1] as RequestInit).body))).toMatchObject({ description: "Otra descripción" });
  });

  it("sin cambios en la descripción no viaja el campo", async () => {
    await edit();
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(JSON.parse(String((patches()[0][1] as RequestInit).body))).not.toHaveProperty("description");
  });

  it("el fondo ve el aviso para startups", async () => {
    auth.v = { role: "investor", fund_id: "f1", refreshSession: vi.fn() };
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ...org, type: "fund", id: "f1", name: "Fondo Norte" }) });
    render(<QueryClientProvider client={new QueryClient()}><MyOrganization /></QueryClientProvider>);
    await screen.findByText("Fondo Norte");
    fireEvent.click(screen.getAllByRole("button", { name: /Editar detalles/ })[0]);
    expect(screen.getByText("La ven todas las startups con las que esté conectado el fondo.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver cómo lo ve una startup" })).toBeInTheDocument();
  });

  it("H4: al guardar el perfil del fondo invalida la caché del perfil; el de una startup no", async () => {
    const run = async (type: "fund" | "company") => {
      auth.v = type === "fund" ? { role: "investor", fund_id: "f1", refreshSession: vi.fn() } : { role: "user", company_id: "c1", refreshSession: vi.fn() };
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ...org, type, id: type === "fund" ? "f1" : "c1", name: "Org X" }) });
      const qc = new QueryClient();
      const spy = vi.spyOn(qc, "invalidateQueries");
      const view = render(<QueryClientProvider client={qc}><MyOrganization /></QueryClientProvider>);
      await screen.findByText("Org X");
      fireEvent.click(screen.getAllByRole("button", { name: /Editar detalles/ })[0]);
      fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
      await waitFor(() => expect(patches().length).toBeGreaterThan(0));
      await waitFor(() => expect(screen.queryByRole("button", { name: "Guardar cambios" })).toBeNull());
      view.unmount();
      return spy;
    };
    const fundSpy = await run("fund");
    expect(fundSpy).toHaveBeenCalledWith({ queryKey: ["my-fund-profile"] });
    fetchMock.mockClear();
    const companySpy = await run("company");
    expect(companySpy).not.toHaveBeenCalled();
  });
});
