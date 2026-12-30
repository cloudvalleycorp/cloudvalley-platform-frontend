import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Reporting from "@/pages/Reporting";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const auth = vi.hoisted(() => ({ is_owner: true }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ role: "user", company_id: "c1", is_owner: auth.is_owner, loading: false, user: { id: "u1" }, email: "a@b.c" }),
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

/** useUnauthorizedRedirect hace recarga completa (window.location.assign): se observa el assign, no el router. */
function stubLocation(pathname: string, search = "") {
  const real = window.location;
  const assign = vi.fn();
  Object.defineProperty(window, "location", { configurable: true, value: { pathname, search, assign } });
  return { assign, restore: () => Object.defineProperty(window, "location", { configurable: true, value: real }) };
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
    const loc = stubLocation("/reporting", "?q=algo");
    try {
      mockFetch({ reports: () => new Response("{}", { status: 401 }) });
      renderPage("/reporting?q=algo");
      await waitFor(() => expect(loc.assign).toHaveBeenCalledWith(`/login?next=${encodeURIComponent("/reporting?q=algo")}`));
      expect(loc.assign).toHaveBeenCalledTimes(1);
    } finally { loc.restore(); }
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
    renderPage("/reporting?new=1");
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
    renderPage("/reporting?new=1");
    const input = await screen.findByLabelText("Nombre");
    const field = input.closest("div") as HTMLElement;
    expect(field.className).not.toMatch(/(^|\s)p-\d/);
  });
});

describe("Reporting: un solo destino por fila (FND-09)", () => {
  beforeEach(() => {
    auth.is_owner = true;
  });
  afterEach(() => {
    auth.is_owner = true;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const cases: Array<[string, boolean, Record<string, unknown>, string, string]> = [
    ["dueño, sin período", true, { period: null }, "Fijar período", "/reporting/r1"],
    ["dueño, borrador", true, { published_version: null }, "Editar", "/reporting/r1?mode=edit"],
    ["dueño, publicado con cambios sin publicar", true, { published_version: 2, has_unpublished_changes: true }, "Editar", "/reporting/r1?mode=edit"],
    ["dueño, publicado al día", true, { published_version: 2, has_unpublished_changes: false }, "Ver", "/reporting/r1?mode=preview"],
    ["no dueño, borrador", false, { published_version: null }, "Ver", "/reporting/r1?mode=preview"],
    ["no dueño, publicado", false, { published_version: 2, has_unpublished_changes: false }, "Ver", "/reporting/r1?mode=preview"],
  ];

  it.each(cases)("%s: rótulo y destino, y el enlace del nombre va al mismo lugar", async (_n, owner, patch, label, href) => {
    auth.is_owner = owner;
    mockFetch({ reports: () => ok({ reports: [{ ...REPORT, ...patch }] }) });
    renderPage();
    await screen.findByText("Reporte de octubre");
    const row = screen.getByText("Reporte de octubre").closest("a") as HTMLElement;
    expect(row).toHaveAttribute("href", href);
    const btn = screen.getByRole("link", { name: label });
    expect(btn).toHaveAttribute("href", href);
    expect(screen.queryByRole("button", { name: label })).not.toBeInTheDocument();
  });

  it("sin período el texto de la fila no promete que el reporte no cambia", async () => {
    mockFetch({ reports: () => ok({ reports: [{ ...REPORT, period: null }] }) });
    renderPage();
    expect(await screen.findByText("Sin período definido. Fija un mes para que el reporte muestre los datos de ese mes.")).toBeInTheDocument();
  });
});

async function pickPeriod(name: RegExp) {
  const trigger = screen.getByRole("combobox", { name: "Seleccionar período" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  const option = await screen.findByRole("option", { name });
  fireEvent.keyDown(option, { key: "Enter" });
}

describe("Reporting: nuevo reporte, nombre y período (FND-20)", () => {
  beforeEach(() => {
    auth.is_owner = true;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 17));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("el nombre sugerido sale del mes elegido y la ayuda ya no dice que no cambia solo", async () => {
    mockFetch({ reports: () => ok({ reports: [REPORT] }) });
    renderPage("/reporting?new=1");
    expect(await screen.findByLabelText("Nombre")).toHaveValue("Reporte de Noviembre 2026");
    expect(screen.getByText("El reporte muestra los datos de este mes.")).toBeInTheDocument();
    expect(screen.queryByText(/no cambia solo/)).not.toBeInTheDocument();
  });

  it("si el usuario escribe, el nombre deja de seguir al período", async () => {
    mockFetch({ reports: () => ok({ reports: [REPORT] }) });
    renderPage("/reporting?new=1");
    const input = await screen.findByLabelText("Nombre");
    fireEvent.change(input, { target: { value: "Mi reporte" } });
    await pickPeriod(/Oct 2026/);
    expect(screen.getByLabelText("Nombre")).toHaveValue("Mi reporte");
  });

  it("sin tocar el nombre, cambiar el período cambia la sugerencia", async () => {
    mockFetch({ reports: () => ok({ reports: [REPORT] }) });
    renderPage("/reporting?new=1");
    await screen.findByLabelText("Nombre");
    await pickPeriod(/Oct 2026/);
    expect(screen.getByLabelText("Nombre")).toHaveValue("Reporte de Octubre 2026");
  });

  it("nombre vacío: error en el campo, con foco, sin toast ni llamada de alta", async () => {
    const fn = mockFetch({ reports: () => ok({ reports: [REPORT] }) });
    renderPage("/reporting?new=1");
    const input = await screen.findByLabelText("Nombre");
    fireEvent.change(input, { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Crear reporte" }));
    expect(await screen.findByText("Ponle un nombre al reporte.")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Nombre")).toHaveFocus();
    expect(fn.mock.calls.some(([u]) => String(u).includes("create"))).toBe(false);
  });

  it("nombre repetido: aviso suave con enlace al existente, sin bloquear Crear reporte", async () => {
    mockFetch({ reports: () => ok({ reports: [{ ...REPORT, name: "Reporte de Noviembre 2026" }] }) });
    renderPage("/reporting?new=1");
    await screen.findByLabelText("Nombre");
    expect(await screen.findByText("Ya tienes un reporte con ese nombre. Puedes seguir, pero cuesta distinguirlos.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir el reporte existente" })).toHaveAttribute("href", "/reporting/r1?mode=edit");
    expect(screen.getByRole("button", { name: "Crear reporte" })).toBeEnabled();
  });

  it("sin coincidencia no hay aviso", async () => {
    mockFetch({ reports: () => ok({ reports: [REPORT] }) });
    renderPage("/reporting?new=1");
    await screen.findByLabelText("Nombre");
    expect(screen.queryByText(/Ya tienes un reporte con ese nombre/)).not.toBeInTheDocument();
  });
});
