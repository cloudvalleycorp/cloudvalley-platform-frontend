import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { OrganizationSection } from "./OrganizationSection";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user_id: "u1", role: "user", is_owner: true, company_id: "c1", refreshSession: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const fetchMock = vi.fn();
const res = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body, clone() { return this; } });

describe("AUD-069: una falla al leer miembros o solicitudes no se pinta como vacío", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("miembros en 500: LoadError con Reintentar y no 'No hay miembros'; reintentar carga la lista", async () => {
    let usersOk = false;
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("list-users")) {
        return usersOk ? res({ users: [{ user_id: "u2", email: "ana@example.test", full_name: "Ana", role: "user" }] }) : res({}, 500);
      }
      return res({ requests: [], member_permissions: {} });
    });
    render(<MemoryRouter><OrganizationSection /></MemoryRouter>);
    expect(await screen.findByText(/No pudimos cargar los miembros/)).toBeInTheDocument();
    expect(screen.queryByText("No hay miembros para mostrar.")).toBeNull();
    usersOk = true;
    const alert = screen.getByText(/No pudimos cargar los miembros/).closest("[role=alert]") as HTMLElement;
    fireEvent.click(within(alert).getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Ana")).toBeInTheDocument();
  });

  it("solicitudes en 500: aviso con Reintentar, no un silencio que parece 'no hay solicitudes'", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("list-users")) return res({ users: [{ user_id: "u1", email: "yo@example.test", full_name: "Yo", role: "user", is_owner: true }] });
      if (String(url).includes("membership-requests") || String(url).includes("list-membership")) return res({}, 500);
      return res({ member_permissions: {} });
    });
    render(<MemoryRouter><OrganizationSection /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText(/No pudimos cargar las solicitudes pendientes/)).toBeInTheDocument());
  });
});
