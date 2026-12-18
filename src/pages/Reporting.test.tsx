import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Reporting from "@/pages/Reporting";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ role: "user", company_id: "c1", is_owner: true, loading: false, user: { id: "u1" }, email: "a@b.c" }),
}));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

const REPORT = { report_id: "r1", name: "Reporte de octubre", period: "2026-10", updated_at: "2026-10-30T10:00:00Z", published_version: null };

function mockFetch(handlers: { reports: () => Response | Promise<Response>; shares?: () => Response | Promise<Response> }) {
  const fn = vi.fn(async (url: string) => {
    if (String(url).includes("list-financial-report-shares")) return handlers.shares ? handlers.shares() : new Response(JSON.stringify({ shares: [] }), { status: 200 });
    if (String(url).includes("list-financial-reports")) return handlers.reports();
    // La startup ya tiene un valor cargado: sin él, el vacío manda primero a cargar métricas.
    if (String(url).includes("list-records")) return new Response(JSON.stringify({ records: [{ period: "2026-10", revenue: 1 }] }), { status: 200 });
    return new Response("{}", { status: 200 });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

let client: QueryClient;
function renderPage(path = "/reporting") {
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Reporting />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("Reporting: un error del servidor no parece una lista vacía", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("con 500 en la lista muestra el aviso con Reintentar, no el vacío ni 'Nuevo reporte'", async () => {
    mockFetch({ reports: () => new Response("{}", { status: 500 }) });
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar los reportes");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.queryByText(/Todavía no hay reportes/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nuevo reporte" })).not.toBeInTheDocument();
  });

  it("con error de red muestra el mismo aviso", async () => {
    mockFetch({ reports: () => Promise.reject(new TypeError("network")) });
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar los reportes");
    expect(screen.queryByText(/Todavía no hay reportes/)).not.toBeInTheDocument();
  });

  it("con 403 el aviso habla de permisos", async () => {
    mockFetch({ reports: () => new Response("{}", { status: 403 }) });
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("no tiene permiso");
    expect(screen.queryByText(/Todavía no hay reportes/)).not.toBeInTheDocument();
  });

  it("con 401 redirige a /login conservando el destino", async () => {
    mockFetch({ reports: () => new Response("{}", { status: 401 }) });
    renderPage("/reporting?q=algo");
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe(`/login?next=${encodeURIComponent("/reporting?q=algo")}`));
  });

  it("Reintentar vuelve a pedir la lista y muestra los reportes", async () => {
    let calls = 0;
    mockFetch({ reports: () => (++calls <= 2 ? new Response("{}", { status: 500 }) : ok({ reports: [REPORT] })) });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Reporte de octubre")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("con lista vacía real (200) sigue mostrando el estado vacío", async () => {
    mockFetch({ reports: () => ok({ reports: [] }) });
    renderPage();
    expect(await screen.findByText(/Todavía no hay reportes/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("si fallan los shares avisa y no afirma 'Sin compartir'", async () => {
    mockFetch({ reports: () => ok({ reports: [{ ...REPORT, published_version: 1, has_unpublished_changes: false, last_published_at: "2026-10-30T10:00:00Z" }] }), shares: () => new Response("{}", { status: 500 }) });
    renderPage();
    expect(await screen.findByText("Reporte de octubre")).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar con quién has compartido");
    expect(screen.queryByText(/Sin compartir/)).not.toBeInTheDocument();
  });
});

describe("Reporting: se actualiza tras una escritura del Asistente", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("al invalidar las consultas (onAgentWrote) la lista muestra el reporte nuevo", async () => {
    let created = false;
    mockFetch({ reports: () => ok({ reports: created ? [REPORT] : [] }) });
    renderPage();
    expect(await screen.findByText(/Todavía no hay reportes/)).toBeInTheDocument();
    created = true;
    await client.invalidateQueries();
    expect(await screen.findByText("Reporte de octubre")).toBeInTheDocument();
  });
});

describe("Reporting: el mes de un reporte nuevo es el último mes cerrado (FND-19)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 17));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("el selector del diálogo arranca en el mes anterior, no en el mes en curso", async () => {
    mockFetch({ reports: () => ok({ reports: [REPORT] }) });
    renderPage("/reporting?nuevo=1");
    const trigger = await screen.findByRole("combobox", { name: "Seleccionar período" });
    expect(trigger).toHaveTextContent("Nov 2026");
    expect(trigger).not.toHaveTextContent("Dic 2026");
  });
});

describe("Reporting: diálogo Nuevo reporte", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("Nombre y Período comparten el mismo borde izquierdo: el campo Nombre no lleva relleno propio", async () => {
    mockFetch({ reports: () => ok({ reports: [REPORT] }) });
    renderPage("/reporting?nuevo=1");
    const input = await screen.findByLabelText("Nombre");
    const field = input.closest("div") as HTMLElement;
    expect(field.className).not.toMatch(/(^|\s)p-\d/);
  });
});
