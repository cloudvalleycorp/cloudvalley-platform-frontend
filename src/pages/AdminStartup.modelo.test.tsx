import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminStartup from "@/pages/AdminStartup";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" }, email: "admin@cv.com" }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let model: string | null;
let patches: Record<string, unknown>[];

beforeEach(() => {
  patches = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const s = String(url);
    if (init?.method === "PATCH") {
      patches.push(JSON.parse(String(init.body)));
      return json({ ok: true });
    }
    if (s.includes("get-company-profile")) return json({ name: "Alfa", stage: "seed", business_model: model });
    if (s.includes("list-report-status")) return json({ statuses: [] });
    if (s.includes("manage-plans")) return json({ companies: [], funds: [], next_cursor: null });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/admin/startup/c1"]}>
        <Routes>
          <Route path="/admin/startup/:id" element={<AdminStartup />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("AdminStartup: modelo de negocio con el catálogo (ADM-12)", () => {
  it("es un selector con las 6 opciones del catálogo, no un campo libre", async () => {
    model = "saas";
    renderPage();
    const trigger = await screen.findByRole("combobox", { name: "Modelo de negocio" });
    fireEvent.click(trigger);
    const options = within(await screen.findByRole("listbox")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["SaaS", "Marketplace", "E-commerce", "B2B Services", "Consumer", "Otro"]);
  });

  it("un valor heredado se muestra tal cual y guardar sin tocar no lo reescribe", async () => {
    model = "SaaS B2B";
    renderPage();
    const trigger = await screen.findByRole("combobox", { name: "Modelo de negocio" });
    expect(trigger).toHaveTextContent("SaaS B2B");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(patches.length).toBe(1));
    expect(patches[0].business_model).toBe("SaaS B2B");
  });

  it("un valor heredado con espacios se reenvía sin cambios si no se tocó", async () => {
    model = " Saas ";
    renderPage();
    await screen.findByRole("combobox", { name: "Modelo de negocio" });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(patches.length).toBe(1));
    expect(patches[0].business_model).toBe(" Saas ");
  });

  it("elegir una opción manda el id del catálogo", async () => {
    model = "SaaS B2B";
    renderPage();
    fireEvent.click(await screen.findByRole("combobox", { name: "Modelo de negocio" }));
    fireEvent.click(within(await screen.findByRole("listbox")).getByRole("option", { name: "Marketplace" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(patches.length).toBe(1));
    expect(patches[0].business_model).toBe("marketplace");
  });

  it.each(["Saas", " saas "])("el valor %j no duplica la opción: el selector muestra la etiqueta del catálogo y el PATCH conserva el original", async (legacy) => {
    model = legacy;
    renderPage();
    const trigger = await screen.findByRole("combobox", { name: "Modelo de negocio" });
    expect(trigger).toHaveTextContent("SaaS");
    expect(trigger).not.toHaveTextContent("Saas");
    fireEvent.click(trigger);
    const options = within(await screen.findByRole("listbox")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["SaaS", "Marketplace", "E-commerce", "B2B Services", "Consumer", "Otro"]);
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(patches.length).toBe(1));
    expect(patches[0].business_model).toBe(legacy);
  });

  it("un valor fuera del catálogo sigue apareciendo como opción extra", async () => {
    model = "SaaS B2B";
    renderPage();
    fireEvent.click(await screen.findByRole("combobox", { name: "Modelo de negocio" }));
    const options = within(await screen.findByRole("listbox")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["SaaS B2B", "SaaS", "Marketplace", "E-commerce", "B2B Services", "Consumer", "Otro"]);
  });

  it("Etapa y Modelo comparten la clase de alto para que los bordes alineen", async () => {
    model = "saas";
    renderPage();
    const modelo = await screen.findByRole("combobox", { name: "Modelo de negocio" });
    const etapa = screen.getByRole("combobox", { name: "Etapa" });
    expect(etapa.className).toContain("h-control-touch");
    expect(modelo.className).toContain("h-control-touch");
  });
});
