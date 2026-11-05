import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { OrganizationSection } from "./OrganizationSection";

const auth = vi.hoisted(() => ({
  value: {
    user_id: "u1",
    company_name: "Maritos",
    fund_name: null,
    role: "user",
    is_owner: true,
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
      return { ok: true, status: 200, json: async () => ({ requests: [] }) };
    });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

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

  it("quien no es dueño muestra Miembro, y la persona actual lleva 'Vos'", async () => {
    renderIt();
    const ana = (await screen.findByText("Ana")).closest("li") as HTMLElement;
    expect(within(ana).getByText("Miembro")).toBeInTheDocument();
    expect(within(ana).queryByText("Vos")).not.toBeInTheDocument();
    const yo = screen.getByText("Mario").closest("li") as HTMLElement;
    expect(within(yo).getByText("Vos")).toBeInTheDocument();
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
});
