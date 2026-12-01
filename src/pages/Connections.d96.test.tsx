import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Connections from "@/pages/Connections";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const conn = (over: Record<string, unknown>) => ({
  connection_id: "k1", status: "connected", direction: "sent", counterpart_id: "x1", counterpart_name: "Fondo Norte",
  counterpart_type: "fund", message: null, requested_by_name: "Ana", created_at: "2026-09-01T00:00:00Z", responded_at: "2026-09-10T12:00:00Z",
  batch: "2026-A", year: 2026, counterpart_logo_url: null, counterpart_vertical: "Fintech temprana", counterpart_website_url: "https://norte.vc",
  counterpart_linkedin_url: "https://linkedin.com/company/norte", ...over,
});
let connections: Record<string, unknown>[];
let shares: Record<string, unknown>[];
let roadmapTasks: Record<string, unknown>[];

beforeEach(() => {
  vi.clearAllMocks();
  connections = [conn({})];
  shares = [{ connection_id: "k1", report_name: "Board octubre" }];
  roadmapTasks = [
    { startup_task_id: "t1", scope: "fund", fund_id: "x1", status: "pending" },
    { startup_task_id: "t2", scope: "fund", fund_id: "x1", status: "done" },
    { startup_task_id: "t3", scope: "fund", fund_id: "otro", status: "pending" },
  ];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    if (url.includes("list-connections")) return json({ connections });
    if (url.includes("share")) return json({ shares });
    if (url.includes("roadmap")) return json({ pillars: [], tasks: roadmapTasks, readiness_score: 0 });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

const asStartup = (owner = true) => (auth.v = { user: { id: "u" }, loading: false, role: "user", isAdmin: false, fund_id: null, company_id: "c1", is_owner: owner, email: "a@b.c" });
const asFund = () => (auth.v = { user: { id: "u" }, loading: false, role: "investor", isAdmin: false, fund_id: "f1", company_id: null, is_owner: true, email: "a@b.c", fund_name: "F" });
const renderAt = (url = "/conexiones") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <Connections />
      </MemoryRouter>
    </QueryClientProvider>,
  );

// El perfil completo viene de otra consulta; aquí se prueba el resumen de la conexión, que es lo que queda si esa consulta falla.
vi.mock("@/lib/counterpartProfile", async (orig) => ({ ...(await orig<typeof import("@/lib/counterpartProfile")>()), useCounterpartProfile: () => ({ data: undefined, isLoading: false, isError: true }) }));

describe("Conexiones del fondo: navegables (F.5)", () => {
  beforeEach(() => {
    asFund();
    connections = [conn({ counterpart_id: "c9", counterpart_name: "Acme", counterpart_type: "company" })];
  });
  it("el nombre y 'Ver ficha' llevan a /companies/:id", async () => {
    renderAt();
    const name = await screen.findByRole("link", { name: "Acme" });
    expect(name).toHaveAttribute("href", "/companies/c9");
    expect(screen.getByRole("link", { name: "Ver la ficha de Acme" })).toHaveAttribute("href", "/companies/c9");
  });
});

describe("Aprobar conexión: texto real (A-22, D54/D55)", () => {
  it("el fondo ya no lee que no hay pantalla ni que lo publico decide", async () => {
    asFund();
    connections = [conn({ status: "pending", direction: "received", counterpart_name: "Acme", counterpart_type: "company" })];
    renderAt();
    fireEvent.click(await screen.findByRole("button", { name: "Aprobar" }));
    const d = await screen.findByRole("alertdialog");
    expect(d).toHaveTextContent("vas a ver lo que Acme publique y te comparta");
    expect(d).toHaveTextContent("el valor de las métricas que vincule a los requisitos de tu fondo");
    expect(d).not.toHaveTextContent(/Todavía no hay ninguna pantalla|públicos/);
  });
  it("la startup lee que el fondo ve el valor en vivo de todos los períodos hasta desvincular, y lo oculto no se ve", async () => {
    asStartup();
    connections = [conn({ status: "pending", direction: "received" })];
    renderAt();
    fireEvent.click(await screen.findByRole("button", { name: "Aprobar" }));
    const d = await screen.findByRole("alertdialog");
    expect(d).toHaveTextContent("el valor en vivo de las métricas que vincules a sus requisitos, de todos los períodos, hasta que las desvincules");
    expect(d).toHaveTextContent("Una métrica oculta por privacidad no se le muestra mientras esté oculta");
    expect(d).not.toHaveTextContent(/Todavía no hay ninguna pantalla|públicos/);
  });
});

describe("Historial de conexiones cortadas (F.5)", () => {
  beforeEach(() => {
    asStartup();
    connections = [
      conn({}),
      conn({ connection_id: "h1", status: "disconnected", counterpart_name: "Fondo Viejo", responded_at: "2026-10-05T12:00:00Z" }),
      conn({ connection_id: "h2", status: "rejected", counterpart_name: "Fondo Que Rechazó", responded_at: "2026-08-02T12:00:00Z" }),
      conn({ connection_id: "h3", status: "expired", counterpart_name: "Fondo Vencido", responded_at: null, created_at: "2026-07-01T12:00:00Z" }),
      conn({ connection_id: "h4", status: "cancelled", counterpart_name: "Fondo Cancelado", responded_at: "2026-06-01T12:00:00Z" }),
    ];
  });
  it("aparece aparte y colapsado, con estado y fecha de cada una", async () => {
    renderAt();
    const trigger = await screen.findByRole("button", { name: /Historial de conexiones \(4\)/ });
    expect(screen.queryByText("Fondo Viejo")).not.toBeInTheDocument();
    fireEvent.click(trigger);
    const list = await screen.findByRole("list", { name: "Historial de conexiones" });
    const items = within(list).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Fondo Viejo");
    expect(items[0]).toHaveTextContent("Desconectada");
    expect(list).toHaveTextContent("Rechazada");
    expect(list).toHaveTextContent("Invitación vencida");
    expect(list).toHaveTextContent("Cancelada");
    expect(items[0]).toHaveTextContent("5/10/2026");
  });
  it("sin conexiones cortadas no muestra la sección", async () => {
    connections = [conn({})];
    renderAt();
    await screen.findByText("Fondo Norte");
    expect(screen.queryByText(/Historial de conexiones/)).not.toBeInTheDocument();
  });
});

describe("Perfil del fondo para la startup (F.2)", () => {
  beforeEach(() => asStartup());
  it("'Ver perfil' despliega el perfil bajo la fila, en un clic y sin cambiar de pantalla", async () => {
    renderAt();
    fireEvent.click(await screen.findByRole("button", { name: "Ver el perfil de Fondo Norte" }));
    expect(await screen.findByTestId("fund-profile-inline")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it.skip("(retirado) el panel lateral ya no se abre desde Conexiones", async () => {
    renderAt("/conexiones?panel=fondo-x1");
    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByText("Tesis").nextSibling).toHaveTextContent("Fintech temprana");
    expect(within(panel).getByRole("link", { name: "norte.vc" })).toHaveAttribute("href", "https://norte.vc");
    expect(within(panel).getByText("Conectados desde").nextSibling).toHaveTextContent("10 de septiembre de 2026");
    await waitFor(() => expect(within(panel).getByText("Board octubre")).toBeInTheDocument());
    expect(panel.textContent).not.toMatch(/plan|tope|pagador|cupo/i);
  });
  it("el enlace profundo ?panel=fondo-<id> despliega el perfil bajo la fila", async () => {
    renderAt("/conexiones?panel=fondo-x1");
    expect(await screen.findByTestId("fund-profile-inline")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("un enlace a un fondo sin conexión viva avisa y no abre nada", async () => {
    renderAt("/conexiones?panel=fondo-no-existe");
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("No encontramos una conexión activa con ese fondo."));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("si el perfil no carga, lo dice sin romper la fila y deja las tareas", async () => {
    renderAt("/conexiones?panel=fondo-x1");
    const inline = await screen.findByTestId("fund-profile-inline");
    expect(inline).toHaveTextContent("No pudimos cargar el perfil del fondo ahora.");
    await waitFor(() => expect(inline).toHaveTextContent("Tareas que te pidió"));
  });
});
