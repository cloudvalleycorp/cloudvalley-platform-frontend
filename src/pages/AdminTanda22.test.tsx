import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminUsers from "@/pages/AdminUsers";
import AdminCompanies from "@/pages/AdminCompanies";
import AdminConnections from "@/pages/AdminConnections";
import { affectedSummary } from "@/lib/bulkDelete";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, email: "admin@cv.test" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const user = (n: number, over: Record<string, unknown> = {}) => ({ user_id: `u${n}`, email: `p${n}@x.test`, full_name: `Persona ${n}`, role: "user", company_id: "c1", is_active: true, ...over });
const connection = (over: Record<string, unknown>) => ({
  connection_id: "k1", status: "connected", company_id: "c1", company_name: "Acme", fund_id: "f1", fund_name: "Fondo Norte",
  requested_by_org_type: "fund", requested_by_name: "Ana", created_at: "2026-11-01T00:00:00Z", ...over,
});
let connections: unknown[];
let posts: Record<string, unknown>[];

beforeEach(() => {
  connections = [connection({})];
  posts = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)));
      return json({});
    }
    if (url.includes("list-all-connections")) return json({ connections });
    if (url.includes("list-users")) return json({ users: [user(1, { is_owner: true }), user(2, { is_owner: false })] });
    if (url.includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme", is_active: true }, { company_id: "c2", name: "Beta", is_active: true }] });
    return json({ funds: [] });
  });
});
afterEach(() => vi.restoreAllMocks());

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}
const renderAt = (page: React.ReactNode, entry: string | { pathname: string; state: unknown } = "/") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[entry]}>
        {page}
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("ADM-17: selección masiva", () => {
  it("la barra va después de la tabla y la confirmación nombra lo afectado", async () => {
    renderAt(<AdminCompanies />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    const bar = screen.getByRole("region", { name: "Acciones sobre la selección" });
    expect(screen.getByRole("table").compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(bar).getByRole("button", { name: "Eliminar" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Se van a eliminar: Acme y Beta.");
  });

  it("con más de 10 nombra 10 y cuenta el resto", () => {
    const names = Array.from({ length: 14 }, (_, i) => `S${i + 1}`);
    expect(affectedSummary(names)).toBe("Se van a eliminar: S1, S2, S3, S4, S5, S6, S7, S8, S9, S10 y 4 más.");
    expect(affectedSummary(["A"])).toBe("Se van a eliminar: A.");
    expect(affectedSummary(["A", "B", "C"], "desactivar")).toBe("Se van a desactivar: A, B y C.");
  });
});

describe("ADM-26: rol en el popover de miembros y enlace a Usuarios", () => {
  it("cada miembro muestra su rol y el enlace no pone el correo en la URL", async () => {
    renderAt(<AdminCompanies />);
    fireEvent.click(await screen.findByRole("button", { name: /2 miembros/ }));
    expect(screen.getByText("Dueño")).toBeInTheDocument();
    expect(screen.getByText("Miembro")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Ver en Usuarios: Persona 2" });
    expect(link).toHaveAttribute("href", "/admin/users");
    fireEvent.click(link);
    expect(screen.getByTestId("where").textContent).toBe("/admin/users");
  });

  it("Usuarios llega con el buscador sembrado, sin escribir nada en la URL", async () => {
    renderAt(<AdminUsers />, { pathname: "/admin/users", state: { userSearch: "p2@x.test" } });
    expect(await screen.findByText("Persona 2")).toBeInTheDocument();
    expect(screen.queryByText("Persona 1")).not.toBeInTheDocument();
    const box = screen.getByRole("textbox", { name: /Buscar por nombre o correo/ });
    expect(box).toHaveValue("p2@x.test");
    fireEvent.change(box, { target: { value: "p2@x" } });
    expect(screen.getByTestId("where").textContent).toBe("/admin/users");
    fireEvent.change(box, { target: { value: "" } });
    expect(await screen.findByText("Persona 1")).toBeInTheDocument();
  });
});

describe("ADM-18: conexiones del admin", () => {
  it("muestra quién inició y deja Desconectar dentro del menú, con la misma confirmación", async () => {
    connections = [connection({}), connection({ connection_id: "k2", company_name: "Beta", requested_by_org_type: "company", requested_by_name: null })];
    renderAt(<AdminConnections />);
    expect(await screen.findByText("Fondo · Ana")).toBeInTheDocument();
    expect(screen.getByText("Startup · Sin dato")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desconectar" })).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("button", { name: "Más acciones de Acme con Fondo Norte" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Desconectar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desconectar" }));
    await waitFor(() => expect(posts).toEqual([{ connection_id: "k1", decision: "disconnect" }]));
  });
});

describe("Tablas de admin: una línea por celda, sin scroll horizontal", () => {
  it("Usuarios: nombre, correo y startup truncados con title y celdas compactas; sin min-w que ensanche la tabla", async () => {
    renderAt(<AdminUsers />);
    const name = await screen.findByText("Persona 1");
    expect(name.className).toContain("truncate");
    expect(name).toHaveAttribute("title", "Persona 1");
    const mail = screen.getByText("p1@x.test");
    expect(mail.className).toMatch(/truncate/);
    expect(mail.className).toContain("max-w-field-md");
    const table = screen.getByRole("table");
    expect(table.innerHTML).not.toContain("min-w-field");
    expect(name.closest("td")!.className).toContain("px-2");
    for (const td of name.closest("tr")!.querySelectorAll("td")) expect(td.className).toContain("align-middle");
  });

  it("Startups: el nombre se trunca con title y la columna Usuarios no parte el aviso 'Sin dueño'", async () => {
    renderAt(<AdminCompanies />);
    const name = await screen.findByText("Acme");
    expect(name.className).toContain("truncate");
    expect(name).toHaveAttribute("title", "Acme");
    const members = screen.getAllByRole("button", { name: /miembros?/ })[0];
    expect(members.closest("td")!.className).toContain("whitespace-nowrap");
    expect(members.closest("td")!.className).toContain("align-middle");
    // El aviso va al lado del botón de miembros, no debajo.
    const note = screen.getAllByText(/Sin dueño/)[0].closest("td")!;
    expect(note.firstElementChild!.className).toMatch(/flex items-center/);
  });
});
