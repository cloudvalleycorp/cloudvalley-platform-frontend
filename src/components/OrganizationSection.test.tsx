import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { OrganizationSection } from "./OrganizationSection";

const auth = vi.hoisted(() => ({
  value: {
    user_id: "u1",
    company_name: "Maritos",
    fund_name: null,
    role: "user",
    is_owner: true,
    company_id: "c1",
    refreshSession: vi.fn(),
  } as Record<string, unknown>,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.value }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const members = [
  { user_id: "u1", email: "yo@x.com", full_name: "Mario", role: "user", is_owner: true },
  { user_id: "u2", email: "ana@x.com", full_name: "Ana", role: "user", is_owner: false },
];

const fetchMock = vi.fn();

const renderIt = () =>
  render(
    <MemoryRouter>
      <OrganizationSection />
    </MemoryRouter>,
  );

describe("OrganizationSection", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("list-users")) return { ok: true, status: 200, json: async () => ({ users: members }) };
      if (String(url).includes("get-my-organization")) return { ok: true, status: 200, json: async () => ({ member_permissions: { edit_values: false, publish: false } }) };
      return { ok: true, status: 200, json: async () => ({ requests: [] }) };
    });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("el dueño ve los permisos del equipo; un miembro no", async () => {
    const { unmount } = renderIt();
    expect(await screen.findByRole("switch", { name: /corregir valores/ })).toBeInTheDocument();
    unmount();
    auth.value = { ...auth.value, is_owner: false };
    renderIt();
    await screen.findByText("Ana");
    expect(screen.queryByRole("switch", { name: /corregir valores/ })).not.toBeInTheDocument();
    auth.value = { ...auth.value, is_owner: true };
  });

  it("el bloque se llama Miembros y no repite el nombre de la tarjeta 'Mi startup'", async () => {
    renderIt();
    await screen.findByText("Mario");
    expect(screen.getByRole("heading", { level: 2, name: /Miembros/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: /^Startup$/ })).not.toBeInTheDocument();
  });

  it("una persona muestra un solo rol visible: Dueño, sin 'Owner' ni 'Miembro' juntos", async () => {
    renderIt();
    const row = (await screen.findByText("Mario")).closest("li") as HTMLElement;
    expect(within(row).getByText("Dueño")).toBeInTheDocument();
    expect(within(row).queryByText("Owner")).not.toBeInTheDocument();
    expect(within(row).queryByText("Miembro")).not.toBeInTheDocument();
  });

  it("quien no es dueño muestra Miembro, y la persona actual lleva 'Tú'", async () => {
    renderIt();
    const ana = (await screen.findByText("Ana")).closest("li") as HTMLElement;
    expect(within(ana).getByText("Miembro")).toBeInTheDocument();
    expect(within(ana).queryByText("Tú")).not.toBeInTheDocument();
    const yo = screen.getByText("Mario").closest("li") as HTMLElement;
    expect(within(yo).getByText("Tú")).toBeInTheDocument();
  });

  it("los controles del dueño dicen 'dueño' y no 'owner'", async () => {
    renderIt();
    await screen.findByText("Ana");
    expect(screen.getByRole("button", { name: "Hacer dueño" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar dueño" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /owner/i })).not.toBeInTheDocument();
  });

  it("sin dueño asignado el aviso habla de dueño", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("list-users"))
        return { ok: true, status: 200, json: async () => ({ users: [{ ...members[1] }] }) };
      return { ok: true, status: 200, json: async () => ({ requests: [] }) };
    });
    renderIt();
    expect(await screen.findByText(/Todavía no hay ningún dueño asignado/)).toBeInTheDocument();
  });

  it("la insignia de rol es aditiva: admin dueño muestra Dueño y Admin; user dueño solo Dueño; user Miembro; investor Miembro; investor dueño solo Dueño", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes("list-users"))
        return {
          ok: true,
          status: 200,
          json: async () => ({
            users: [
              { user_id: "a1", email: "a@x.com", full_name: "Admina", role: "admin", is_owner: true },
              { user_id: "o1", email: "o@x.com", full_name: "Fundadora", role: "user", is_owner: true },
              { user_id: "m1", email: "m@x.com", full_name: "Miembra", role: "user", is_owner: false },
              { user_id: "i1", email: "i@x.com", full_name: "Inversora", role: "investor", is_owner: false },
              { user_id: "i2", email: "i2@x.com", full_name: "Duena Fondo", role: "investor", is_owner: true },
            ],
          }),
        };
      return { ok: true, status: 200, json: async () => ({ requests: [] }) };
    });
    renderIt();
    const row = async (n: string) => (await screen.findByText(n)).closest("li") as HTMLElement;
    const admin = await row("Admina");
    expect(within(admin).getByText("Dueño")).toBeInTheDocument();
    expect(within(admin).getByText("Admin")).toBeInTheDocument();
    const fundadora = await row("Fundadora");
    expect(within(fundadora).getByText("Dueño")).toBeInTheDocument();
    expect(within(fundadora).queryByText("Miembro")).not.toBeInTheDocument();
    expect(within(await row("Miembra")).getByText("Miembro")).toBeInTheDocument();
    expect(within(await row("Inversora")).getByText("Miembro")).toBeInTheDocument();
    expect(within(await row("Inversora")).queryByText("Fondo")).not.toBeInTheDocument();
    const duenaFondo = await row("Duena Fondo");
    expect(within(duenaFondo).getByText("Dueño")).toBeInTheDocument();
    expect(within(duenaFondo).queryByText("Miembro")).not.toBeInTheDocument();
    expect(within(duenaFondo).queryByText("Fondo")).not.toBeInTheDocument();
  });

  it("Hacer dueño pide confirmación y cancelar no envía nada", async () => {
    renderIt();
    await screen.findByText("Ana");
    fireEvent.click(screen.getByRole("button", { name: "Hacer dueño" }));
    expect(screen.getByText("¿Hacer dueño de la startup a Ana? Va a poder aprobar solicitudes, invitar por correo, quitar miembros, publicar, compartir y cambiar la privacidad de tu startup.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === "PATCH")).toBe(false);
  });

  it("en un fondo el traspaso habla del fondo y no de publicar ni de la startup propia", async () => {
    auth.value = { ...auth.value, role: "investor", company_id: null };
    renderIt();
    await screen.findByText("Ana");
    fireEvent.click(screen.getByRole("button", { name: "Hacer dueño" }));
    const text = within(screen.getByRole("alertdialog")).getByText(/¿Hacer dueño del fondo a Ana\?/).textContent ?? "";
    expect(text).toContain("tu fondo");
    expect(text).toContain("decidir las conexiones con startups");
    expect(text).not.toMatch(/publicar|privacidad|tu startup/);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(screen.getByRole("button", { name: "Quitar dueño" }));
    const remove = within(screen.getByRole("alertdialog")).getByText(/como dueño del fondo\?/).textContent ?? "";
    expect(remove).not.toMatch(/publicar|privacidad|la startup/);
    auth.value = { ...auth.value, role: "user", company_id: "c1" };
  });

  it("confirmar Hacer dueño envía el cambio", async () => {
    renderIt();
    await screen.findByText("Ana");
    fireEvent.click(screen.getByRole("button", { name: "Hacer dueño" }));
    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Hacer dueño" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === "PATCH")).toBe(true));
  });

  it("Quitar dueño también pide confirmación", async () => {
    renderIt();
    await screen.findByText("Mario");
    fireEvent.click(screen.getByRole("button", { name: "Quitar dueño" }));
    expect(screen.getByText(/¿Quitar a Mario como dueño de la startup\?/)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === "PATCH")).toBe(false);
  });
});
