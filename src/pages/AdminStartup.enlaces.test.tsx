import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminStartup from "@/pages/AdminStartup";
import AdminUsers from "@/pages/AdminUsers";
import AdminConnections from "@/pages/AdminConnections";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" }, email: "admin@cv.com" }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const u = (id: string, company_id: string | null, is_active = true) => ({
  user_id: id, email: `${id}@x.com`, full_name: `Persona ${id}`, role: "user", company_id, company_name: null, fund_id: null, fund_name: null, is_active, created_at: null, last_login_at: null,
});
const conn = (id: string, company_id: string, status: string) => ({
  connection_id: id, status, company_id, company_name: `Empresa ${company_id}`, fund_id: "f1", fund_name: "Fondo Uno",
  requested_by_org_type: "company", requested_by_name: "Ana", message: null, batch: null, year: null, created_at: "2026-12-01T00:00:00Z", responded_at: null,
});
let users: () => Response;
let companies: () => Response;
let connections: () => Response;
let statuses: () => Response;

beforeEach(() => {
  companies = () => json({ companies: [{ company_id: "c1", name: "Alfa" }, { company_id: "c2", name: "Beta" }] });
  users = () => json({ users: [u("u1", "c1"), u("u2", "c1"), u("u3", "c1", false), u("u4", "c2")] });
  connections = () => json({ connections: [conn("k1", "c1", "connected"), conn("k2", "c1", "pending"), conn("k3", "c2", "connected")] });
  statuses = () =>
    json({ statuses: [
      { company_id: "c1", period: "2026-07", status: "reportado" },
      { company_id: "c1", period: "2026-08", status: "con_errores" },
      { company_id: "c1", period: "2026-09", status: "reportado" },
      { company_id: "c1", period: "2026-10", status: "reportado" },
      { company_id: "c1", period: "2026-11", status: "pendiente" },
    ] });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const s = String(url);
    if (s.includes("get-company-profile")) return json({ name: "Alfa", stage: "seed" });
    if (s.includes("list-report-status")) return statuses();
    if (s.includes("manage-plans")) return json({ companies: [], funds: [], next_cursor: null });
    if (s.includes("list-users")) return users();
    if (s.includes("list-companies")) return companies();
    if (s.includes("list-funds")) return json({ funds: [] });
    if (s.includes("list-all-connections") || s.includes("connections")) return connections();
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

const wrap = (entry: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/admin/startup/:id" element={<AdminStartup />} />
          <Route path="/admin/users" element={<AdminUsers />} />
          <Route path="/admin/connections" element={<AdminConnections />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("AdminStartup: tarjetas con enlace", () => {
  it("Miembros y Conexiones llevan conteo (sin desactivados) y enlaces por id; Últimos reportes muestra 3", async () => {
    wrap("/admin/startup/c1");
    expect(await screen.findByText("2 miembros activos")).toBeInTheDocument();
    expect(await screen.findByText("1 conexión activa")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver miembros" })).toHaveAttribute("href", "/admin/users?empresa=c1");
    expect(screen.getByRole("link", { name: "Ver conexiones" })).toHaveAttribute("href", "/admin/connections?empresa=c1");
    expect(screen.getByText("octubre 2026")).toBeInTheDocument();
    expect(screen.getByText("agosto 2026")).toBeInTheDocument();
    expect(screen.queryByText("julio 2026")).not.toBeInTheDocument();
    expect(screen.queryByText("noviembre 2026")).not.toBeInTheDocument();
  });

  it("una tarjeta que falla muestra su error con reintento y no bloquea la ficha", async () => {
    users = () => json({}, 500);
    wrap("/admin/startup/c1");
    expect(await screen.findByText("No pudimos cargar los miembros.")).toBeInTheDocument();
    expect(await screen.findByText("1 conexión activa")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Alfa" })).toBeInTheDocument();
    users = () => json({ users: [u("u1", "c1")] });
    fireEvent.click(within(screen.getByText("No pudimos cargar los miembros.").closest("[role=alert]") as HTMLElement).getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("1 miembro activo")).toBeInTheDocument();
  });
});

describe("filtros por id desde la ficha", () => {
  it("AdminUsers filtra por ?empresa= y avisa si el id no existe", async () => {
    const first = wrap("/admin/users?empresa=c1");
    expect(await screen.findByText("Persona u1")).toBeInTheDocument();
    expect(screen.queryByText("Persona u4")).not.toBeInTheDocument();
    expect(screen.getByText("Mostrando los usuarios de Alfa (3 usuarios, 2 activos).")).toBeInTheDocument();
    first.unmount();
  });

  it("AdminUsers no muestra el aviso del filtro mientras la lista de startups carga ni si falló", async () => {
    companies = () => json({}, 500);
    wrap("/admin/users?empresa=c1");
    expect(await screen.findByText("Persona u1")).toBeInTheDocument();
    expect(screen.queryByText(/Mostrando los usuarios/)).not.toBeInTheDocument();
    expect(screen.queryByText(/elegid/)).not.toBeInTheDocument();
  });

  it("AdminUsers con un id inexistente avisa y deja la lista sin filtrar", async () => {
    wrap("/admin/users?empresa=nada");
    expect(await screen.findByText("No encontramos esa startup.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar filtro" })).toBeInTheDocument();
    for (const n of ["u1", "u2", "u3", "u4"]) expect(screen.getByText(`Persona ${n}`)).toBeInTheDocument();
  });

  it("AdminUsers con un fondo inexistente avisa y deja la lista sin filtrar", async () => {
    users = () => json({ users: [u("u1", "c1"), u("u4", "c2")] });
    wrap("/admin/users?fondo=nada");
    expect(await screen.findByText("No encontramos ese fondo.")).toBeInTheDocument();
    expect(screen.getByText("Persona u1")).toBeInTheDocument();
    expect(screen.getByText("Persona u4")).toBeInTheDocument();
  });

  it("AdminConnections filtra por ?empresa=", async () => {
    wrap("/admin/connections?empresa=c1");
    expect(await screen.findByText("Mostrando las conexiones de Alfa.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Empresa c2")).not.toBeInTheDocument());
    expect(screen.getAllByText("Empresa c1").length).toBeGreaterThan(0);
  });

  it("AdminConnections con una startup inexistente avisa y muestra la lista completa", async () => {
    wrap("/admin/connections?empresa=nada");
    expect(await screen.findByText("No encontramos esa startup.")).toBeInTheDocument();
    expect(screen.queryByText(/o el identificador no existe/)).not.toBeInTheDocument();
    expect(screen.getAllByText("Empresa c1").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Empresa c2").length).toBeGreaterThan(0);
  });

  it("AdminConnections con un fondo inexistente avisa y muestra la lista completa", async () => {
    wrap("/admin/connections?fondo=nada");
    expect(await screen.findByText("No encontramos ese fondo.")).toBeInTheDocument();
    expect(screen.getAllByText("Empresa c2").length).toBeGreaterThan(0);
  });

  it("AdminConnections con una startup que existe y no tiene conexiones lo dice distinto, con la lista vacía", async () => {
    connections = () => json({ connections: [conn("k3", "c2", "connected")] });
    wrap("/admin/connections?empresa=c1");
    expect(await screen.findByText("Esta startup no tiene conexiones.")).toBeInTheDocument();
    expect(screen.queryByText("No encontramos esa startup.")).not.toBeInTheDocument();
    expect(screen.queryByText("Empresa c2")).not.toBeInTheDocument();
  });

  it("AdminConnections no afirma nada mientras la lista de startups no cargó", async () => {
    let release: (r: Response) => void = () => {};
    const gate = new Promise<Response>((r) => { release = r; });
    const base = globalThis.fetch as unknown as (u: unknown) => Promise<Response>;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => (String(url).includes("list-companies") ? gate : base(url)));
    wrap("/admin/connections?empresa=nada");
    await screen.findAllByText("Empresa c1").catch(() => null);
    await waitFor(() => expect(screen.queryByText(/Cargando|animate/)).toBeNull());
    expect(screen.queryByText("No encontramos esa startup.")).not.toBeInTheDocument();
    expect(screen.queryByText(/no tiene conexiones/)).not.toBeInTheDocument();
    release(json({ companies: [{ company_id: "c1", name: "Alfa" }] }));
    expect(await screen.findByText("No encontramos esa startup.")).toBeInTheDocument();
  });
});

describe("ficha: enlaces de acción", () => {
  it("Ver miembros y Ver conexiones son ActionLink con altura mínima de los tokens", async () => {
    wrap("/admin/startup/c1");
    await screen.findByText("2 miembros activos");
    for (const name of ["Ver miembros", "Ver conexiones"]) {
      const a = screen.getByRole("link", { name });
      expect(a).toHaveClass("hit-target", "min-h-btn-sm");
    }
  });
});
