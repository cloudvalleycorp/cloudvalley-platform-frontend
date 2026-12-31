import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminFunds from "@/pages/AdminFunds";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "a" }, loading: false, isAdmin: true, role: "admin" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const SERVER_TEXT = "La suma de topes pasaría a 30 y el límite total es 20.";
let rejection: Record<string, unknown>;
let patchNetworkError = false;

beforeEach(() => {
  vi.clearAllMocks();
  rejection = { error: SERVER_TEXT, code: "pilot_cap_exceeded" };
  patchNetworkError = false;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (init?.method === "PATCH" && patchNetworkError) throw new TypeError("network");
    if (init?.method === "POST" || init?.method === "PATCH") return json(rejection, 409);
    if (url.includes("list-funds")) return json({ funds: [{ fund_id: "f1", name: "Fondo Norte", is_active: false, portfolio: [], created_at: null, is_demo: false }] });
    return json({ companies: [], users: [], funds: [], next_cursor: null });
  });
});
afterEach(() => vi.restoreAllMocks());

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/admin/funds"]}>
        <AdminFunds />
      </MemoryRouter>
    </QueryClientProvider>,
  );

const expectLimitLink = async () => {
  expect(await screen.findByRole("alert")).toHaveTextContent(SERVER_TEXT);
  const link = screen.getByRole("link", { name: "Abrir el límite (pestaña nueva)" });
  expect(link).toHaveAttribute("href", "/admin/plans?block=seats");
  expect(link).toHaveAttribute("target", "_blank");
  expect(toast.success).not.toHaveBeenCalled();
};

const createFund = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Nuevo fondo" }));
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Fondo Sur" } });
  fireEvent.click(screen.getByRole("button", { name: "Crear" }));
};

describe("AdminFunds: rechazo por el límite total de conexiones", () => {
  it("Nuevo fondo muestra el texto del servidor con el enlace al límite", async () => {
    renderPage();
    await createFund();
    await expectLimitLink();
  });

  it("otro rechazo del alta no ofrece el enlace al límite", async () => {
    rejection = { error: "Ya existe un fondo con ese nombre.", code: "duplicate_name" };
    renderPage();
    await createFund();
    expect(await screen.findByRole("alert")).toHaveTextContent("Ya existe un fondo con ese nombre.");
    expect(screen.queryByRole("link", { name: "Abrir el límite (pestaña nueva)" })).toBeNull();
  });

  it("Reactivar un fondo deja el rechazo y el enlace dentro del diálogo", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    fireEvent.click(screen.getByRole("switch", { name: "Reactivar fondo" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await expectLimitLink();
    expect(screen.getByRole("dialog")).toHaveTextContent(SERVER_TEXT);
  });

  it("combinado: tras el 409 con enlace, un error de red posterior reemplaza el mensaje por el de red", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    fireEvent.click(screen.getByRole("switch", { name: "Reactivar fondo" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await expectLimitLink();
    patchNetworkError = true;
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.getByRole("dialog")).toHaveTextContent(/conexi/i));
    expect(screen.getByRole("dialog")).not.toHaveTextContent(SERVER_TEXT);
    expect(screen.queryByRole("link", { name: "Abrir el límite (pestaña nueva)" })).toBeNull();
    expect(toast.success).not.toHaveBeenCalled();
  });
});
