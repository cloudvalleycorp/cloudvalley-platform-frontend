import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminStartup from "@/pages/AdminStartup";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/components/admin/CompanyPlanPanel", () => ({
  CompanyPlanPanel: () => <input aria-label="Estado del panel del plan" defaultValue="" />,
}));
const nav = vi.hoisted(() => ({ redirectToLogin: vi.fn() }));
vi.mock("@/lib/navigation", async (orig) => ({ ...(await orig<typeof import("@/lib/navigation")>()), redirectToLogin: nav.redirectToLogin }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let profileStatus: number;
let patchStatus: number;
let profileCalls: number;

beforeEach(() => {
  profileStatus = 200;
  patchStatus = 500;
  profileCalls = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (init?.method === "PATCH") return json({ error: "x" }, patchStatus);
    if (url.includes("get-company-profile")) {
      profileCalls += 1;
      return profileStatus === 200 ? json({ name: "Alfa", stage: "seed", business_model: null, internal_notes: "" }) : json({}, profileStatus);
    }
    if (url.includes("list-report-status")) return json({ statuses: [] });
    return json({ users: [], connections: [] });
  });
});
afterEach(() => vi.restoreAllMocks());

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/admin/startup/c1"]}>
        <Routes><Route path="/admin/startup/:id" element={<AdminStartup />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("AUD-099: AdminStartup", () => {
  it("un error al guardar no desmonta la página, se muestra en línea y conserva lo escrito", async () => {
    renderPage();
    const notes = await screen.findByLabelText(/Notas internas/);
    fireEvent.change(notes, { target: { value: "nota importante" } });
    const panel = screen.getByLabelText("Estado del panel del plan");
    fireEvent.change(panel, { target: { value: "borrador del plan" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    const alert = await screen.findByText(/No se pudo guardar los detalles/);
    expect(alert.closest("[role=alert]")).not.toBeNull();
    expect(screen.getByLabelText(/Notas internas/)).toHaveValue("nota importante");
    expect(screen.getByLabelText("Estado del panel del plan")).toHaveValue("borrador del plan");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
  });

  it("un guardado correcto vuelve a pedir el perfil sin desmontar la ficha (el panel conserva su estado)", async () => {
    patchStatus = 200;
    renderPage();
    const panel = await screen.findByLabelText("Estado del panel del plan");
    fireEvent.change(panel, { target: { value: "borrador del plan" } });
    const before = profileCalls;
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(profileCalls).toBeGreaterThan(before));
    expect(screen.getByLabelText("Estado del panel del plan")).toBe(panel);
    expect(panel).toHaveValue("borrador del plan");
  });

  it("un 500 al cargar muestra el error con Reintentar, no 'puede que ya no exista'", async () => {
    profileStatus = 500;
    renderPage();
    // Un 5xx se reintenta una vez solo (retryUnlessClientError) antes de mostrar el error.
    expect(await screen.findByRole("alert", {}, { timeout: 4000 })).toHaveTextContent("No pudimos cargar esta startup.");
    expect(screen.queryByText(/ya no exista/)).toBeNull();
    profileStatus = 200;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Alfa")).toBeInTheDocument();
  });

  it("un 403 al cargar no ofrece Reintentar", async () => {
    profileStatus = 403;
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("no tiene permiso");
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("un 401 al cargar lleva a /login", async () => {
    profileStatus = 401;
    renderPage();
    await waitFor(() => expect(nav.redirectToLogin).toHaveBeenCalled());
  });
});
