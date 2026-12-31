import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { memoryText } from "@/lib/memoryText";
import { AiConnectionsSection } from "./AiConnectionsSection";

const h = vi.hoisted(() => ({
  auth: { email: "ana@example.com", signOut: vi.fn(), role: "user", company_id: "c1", fund_id: null, company_name: "Acme SA", fund_name: null, is_owner: true } as Record<string, unknown>,
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => h.auth, REQUEST_MAGIC_LINK_URL: "https://api.test/request-magic-link" }));
vi.mock("sonner", () => ({ toast: h.toast }));

type Route_ = (init?: RequestInit) => { status?: number; body: unknown };
let routes: Record<string, Route_> = {};
const calls: string[] = [];

const conn = (id: string, over: Record<string, unknown> = {}) => ({ id, client: "Claude", state: "active", created: "2026-11-20T10:00:00Z", expires: null, last_used: null, scope: "x", ...over });
const list = (over: Record<string, unknown> = {}) => ({
  connections: [conn("conn_1")],
  entitlement: true,
  org_enabled: true,
  switch: true,
  clients: [{ name: "Claude", open_url: "https://claude.ai/settings", steps: ["Abre Configuración.", "Pega la dirección."] }],
  direction: "https://mcp.example.test/mcp",
  owners_only: false,
  has_active_owner: true,
  ...over,
});

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

function setup(requested = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/settings/conexiones-ia"]}>
        <Routes>
          <Route path="/settings/conexiones-ia" element={<AiConnectionsSection requested={requested} />} />
          <Route path="/login" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  calls.length = 0;
  h.auth = { email: "ana@example.com", signOut: vi.fn(), role: "user", company_id: "c1", fund_id: null, company_name: "Acme SA", fund_name: null, is_owner: true };
  h.toast.success.mockClear();
  h.toast.error.mockClear();
  routes = { "mcp-connections-list": () => ({ body: list() }) };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = String(url).split("/").pop() as string;
      calls.push(`${init?.method ?? "GET"} ${key}${init?.body ? ` ${init.body}` : ""}`);
      const r = (routes[key] ?? (() => ({ status: 404, body: {} })))(init);
      return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const click = async (el: Element) => void (await act(async () => void fireEvent.click(el)));
const posts = () => calls.filter((c) => c.startsWith("POST"));
const member = () => {
  h.auth = { ...h.auth, is_owner: false };
};

describe("estados del bloque Conexiones de IA", () => {
  it("cargando: muestra el esqueleto", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    setup();
    expect(screen.getByRole("status", { name: "Cargando tus conexiones" })).toBeInTheDocument();
  });

  it("error por la ruta: alerta y Reintentar vuelve a pedir", async () => {
    routes["mcp-connections-list"] = () => ({ status: 503, body: { code: "check_failed" } });
    setup();
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar tus conexiones. Prueba de nuevo.");
    routes["mcp-connections-list"] = () => ({ body: list() });
    await click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("link", { name: /Abrir Claude/ })).toBeInTheDocument();
  });

  it("primera lectura bien y relectura con 503: la vista conserva la dirección y los pasos", async () => {
    let n = 0;
    routes["mcp-connections-list"] = () => (n++ === 0 ? { body: list() } : { status: 503, body: { code: "check_failed" } });
    setup();
    expect(await screen.findByTestId("ai-address")).toBeInTheDocument();
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    await waitFor(() => expect(calls.length).toBeGreaterThan(1));
    expect(screen.getByTestId("ai-address")).toBeInTheDocument();
    expect(screen.queryByText("No pudimos cargar tus conexiones. Prueba de nuevo.")).toBeNull();
  });

  it("error fuera de la ruta: el bloque se oculta", async () => {
    routes["mcp-connections-list"] = () => ({ status: 503, body: { code: "check_failed" } });
    const { container } = setup(false);
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    await waitFor(() => expect(container.querySelector("[data-testid='block-ai-connections']")).toBeNull());
  });

  it("403 role_not_allowed dentro de Integraciones: una frase con contacto, sin mencionar el plan ni botones", async () => {
    routes["mcp-connections-list"] = () => ({ status: 403, body: { code: "role_not_allowed" } });
    const { container } = setup();
    expect(await screen.findByText(/Tu cuenta no puede conectar Claude por ahora\. Si crees que es un error, escríbenos a/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/plan/i);
    expect(screen.queryByRole("link", { name: "Tu plan" })).toBeNull();
    expect(screen.getByRole("link", { name: "team@cloudvalley.vc" })).toHaveAttribute("href", "mailto:team@cloudvalley.vc");
    expect(screen.queryByRole("button", { name: "Copiar dirección" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Abrir/ })).toBeNull();
  });

  it("403 role_not_allowed siendo miembro: la misma frase, sin rama por dueño", async () => {
    member();
    routes["mcp-connections-list"] = () => ({ status: 403, body: { code: "role_not_allowed" } });
    const { container } = setup();
    expect(await screen.findByText(/Tu cuenta no puede conectar Claude por ahora/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/plan|dueño/i);
    expect(screen.getByRole("link", { name: "team@cloudvalley.vc" })).toBeInTheDocument();
  });

  it("403 not_allowed fuera de la ruta: el bloque se oculta", async () => {
    routes["mcp-connections-list"] = () => ({ status: 403, body: { code: "not_allowed" } });
    const { container } = setup(false);
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    await waitFor(() => expect(container.querySelector("[data-testid='block-ai-connections']")).toBeNull());
  });

  it("error del endpoint dentro de Integraciones: muestra el error con Reintentar y vuelve a leer", async () => {
    routes["mcp-connections-list"] = () => ({ status: 503, body: { code: "check_failed" } });
    setup();
    expect(await screen.findByText("No pudimos cargar tus conexiones. Prueba de nuevo.")).toBeInTheDocument();
    const before = calls.length;
    await click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
  });

  it("sin plan y miembro de un fondo: el texto nombra la entidad correcta", async () => {
    h.auth = { ...h.auth, role: "investor", company_id: null, fund_id: "f1", fund_name: "Fondo Norte", is_owner: false };
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [], org_enabled: false }) });
    setup();
    expect(await screen.findByText(/Conectar con Claude todavía no está habilitado para tu fondo/)).toBeInTheDocument();
  });

  it("sin plan y miembro de una startup: dice que lo gestiona el dueño, sin botón Abrir, sin dirección ni pasos", async () => {
    member();
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [], entitlement: false }) });
    const { container } = setup();
    expect(await screen.findByText("El plan lo gestiona el dueño de tu startup. Si te interesa Premium, coméntaselo.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Abrir/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Hablar sobre Premium/ })).toBeNull();
    expect(screen.queryByRole("link", { name: "Ver Tu plan" })).toBeNull();
    expect(container.textContent).not.toMatch(/team@cloudvalley\.vc/);
  });

  it("sin plan, sin conexiones: tarjeta de Premium, sin dirección, pasos, Abrir ni Copiar; el dueño ve Hablar sobre Premium y Ver Tu plan", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [], entitlement: false }) });
    const { container } = setup();
    expect(await screen.findByRole("heading", { name: "Conectar con Claude está incluido en Premium" })).toBeInTheDocument();
    expect(screen.getByText("Tu plan actual no lo incluye.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Hablar sobre Premium" }).getAttribute("href")).toMatch(/^mailto:team@cloudvalley\.vc/);
    expect(screen.getByRole("link", { name: "Ver Tu plan" })).toHaveAttribute("href", "/plan");
    expect(screen.getByRole("heading", { name: "Qué puedes hacer con Claude" })).toBeInTheDocument();
    expect(screen.queryByTestId("ai-address")).toBeNull();
    expect(screen.queryByRole("button", { name: "Copiar dirección" })).toBeNull();
    expect(screen.queryByText("Abre Configuración.")).toBeNull();
    expect(container.textContent).not.toContain("mcp.example.test");
    expect(container.textContent).not.toMatch(/Pasos|Abrir|siguen guardadas/);
    expect(screen.queryByText("Quién puede conectar Claude")).toBeNull();
  });

  it("sin plan y sin dirección ni clientes en la respuesta (servidor futuro): misma tarjeta, nada de dirección en el DOM", async () => {
    routes["mcp-connections-list"] = () => ({ body: { connections: [], entitlement: false, org_enabled: true, switch: true, owners_only: false, has_active_owner: true } });
    const { container } = setup();
    expect(await screen.findByRole("heading", { name: "Conectar con Claude está incluido en Premium" })).toBeInTheDocument();
    expect(screen.queryByTestId("ai-address")).toBeNull();
    expect(container.textContent).not.toMatch(/https?:\/\//);
  });

  it("entitlement null en startup: texto neutro con Reintentar, sin conectar ni error rojo; Reintentar vuelve a leer", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ entitlement: null }) });
    setup();
    expect(await screen.findByText("No pudimos comprobar tu plan. Prueba de nuevo en unos segundos.")).toBeInTheDocument();
    expect(screen.queryByTestId("ai-address")).toBeNull();
    expect(screen.queryByRole("link", { name: /Abrir/ })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/Premium/)).toBeNull();
    const before = calls.length;
    await click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
  });

  it("el fondo con entitlement null o false no ve plan ni Premium y conecta normal", async () => {
    h.auth = { ...h.auth, role: "investor", company_id: null, fund_id: "f1", fund_name: "Fondo Norte", is_owner: true };
    for (const entitlement of [null, false, true]) {
      routes["mcp-connections-list"] = () => ({ body: list({ entitlement }) });
      const { container, unmount } = setup();
      expect(await screen.findByTestId("ai-address")).toBeInTheDocument();
      expect(container.textContent).not.toMatch(/premium|Tu plan|mis métricas|tengo cargadas/i);
      expect(container.textContent).toContain("¿Qué startups tengo conectadas?");
      unmount();
    }
  });

  it("plan vencido con conexiones: el dueño conserva el texto; el miembro no promete deshacer lo ajeno; con solo dueños no menciona deshacer", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ entitlement: false }) });
    const owner = setup();
    expect(await screen.findByText(/Sí puedes deshacer una carga reciente que hiciste con Claude\.$/)).toBeInTheDocument();
    owner.unmount();
    member();
    const m = setup();
    expect(await screen.findByText(/una carga reciente que hiciste con Claude, dentro de las 72 horas\./)).toBeInTheDocument();
    m.unmount();
    routes["mcp-connections-list"] = () => ({ body: list({ entitlement: false, owners_only: true }) });
    setup();
    const cause = await screen.findByText("Tus conexiones siguen guardadas, pero no funcionan mientras tu plan no lo incluya.");
    expect(cause.textContent).not.toMatch(/deshacer/i);
    expect(screen.queryByText(/Sí puedes deshacer/)).toBeNull();
  });

  it("organización deshabilitada, sin conexiones: solo la frase de causa", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [], org_enabled: false }) });
    const { container } = setup();
    expect(await screen.findByText(/Conectar con Claude todavía no está habilitado para tu startup/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Si Claude dejó de funcionar/);
  });

  it("sin clientes se da la dirección una sola vez, sin botón Abrir ni pasos", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ clients: [] }) });
    const { container } = setup();
    expect(await screen.findByText(/Copia esta dirección y pégala en Claude para añadir CloudValley/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Abrir/ })).toBeNull();
    expect(container.textContent?.match(/copia esta dirección/gi)).toHaveLength(1);
  });

  it("con un cliente con enlace: un solo botón primario Abrir Claude, nada de instrucciones repetidas", async () => {
    const { container } = setup();
    const open = await screen.findByRole("link", { name: /Abrir Claude/ });
    expect(open).toHaveAccessibleName("Abrir Claude (se abre en otra pestaña)");
    expect(container.textContent).not.toMatch(/Usa el botón Abrir|Para empezar:|Cómo agregarla/);
    expect(screen.getAllByRole("link", { name: /Abrir/ })).toHaveLength(1);
  });

  it("dos clientes con el mismo nombre, en cualquier orden: un bloque, un botón y los otros pasos plegados", async () => {
    const a = { name: "Claude", open_url: "https://claude.ai/a", steps: ["Paso A"] };
    const b = { name: "Claude ", open_url: "https://claude.ai/b?x=1", steps: ["Paso B"] };
    for (const clients of [[a, b], [b, a]]) {
      routes["mcp-connections-list"] = () => ({ body: list({ clients }) });
      const { unmount } = setup();
      await screen.findByRole("link", { name: /Abrir Claude/ });
      expect(screen.getAllByTestId("ai-client-group")).toHaveLength(1);
      expect(screen.getAllByRole("link", { name: /Abrir/ })).toHaveLength(1);
      expect(screen.getByRole("link", { name: /Abrir/ })).toHaveAttribute("href", "https://claude.ai/b?x=1");
      expect(screen.getByText("Paso B")).toBeInTheDocument();
      expect(screen.queryByText("Paso A")).toBeNull();
      await click(screen.getByRole("button", { name: "Otra forma de agregarlo" }));
      expect(screen.getByText("Paso A")).toBeInTheDocument();
      unmount();
    }
  });

  it("grupo sin ningún open_url: pasos sin botón Abrir", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ clients: [{ name: "Claude", open_url: "", steps: ["Solo pasos"] }] }) });
    setup();
    expect(await screen.findByText("Solo pasos")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Abrir/ })).toBeNull();
  });

  it("orden con acceso: Conectar, Abrir, pasos, frase de prueba y dirección de respaldo; Qué puedes hacer en la otra tarjeta; Tus conexiones y Quién puede conectar debajo", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [] }) });
    setup();
    const open = await screen.findByRole("link", { name: /Abrir Claude/ });
    const step = screen.getByText("Abre Configuración.");
    const phrase = screen.getByText("Para probar, pregúntale: «¿Qué métricas tengo cargadas?»");
    const address = screen.getByTestId("ai-address");
    const list_ = screen.getByRole("heading", { name: "Tus conexiones" });
    const who = screen.getByRole("heading", { name: "Quién puede conectar Claude" });
    const follows = (x: Element, y: Element) => expect(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    follows(open, step);
    follows(step, phrase);
    follows(phrase, address);
    follows(address, list_);
    follows(list_, who);
    expect(screen.getByText("Si el formulario no trae la dirección, cópiala de aquí.")).toBeInTheDocument();
  });

  it("el servidor cierra un paso con una frase de prueba: no se muestra (la pone el catálogo)", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ clients: [{ name: "Claude", open_url: "https://claude.ai/x", steps: ["Toca Permitir. Para probar, preguntale: Como van mis metricas este mes?"] }] }) });
    const { container } = setup();
    await screen.findByText("Toca Permitir.");
    expect(container.textContent).not.toMatch(/mis metricas/i);
  });

  it("Qué puedes hacer con Claude, startup: 4 puntos, nota de origen y No puede, en su propia tarjeta junto a Conectar", async () => {
    setup();
    const title = await screen.findByRole("heading", { level: 2, name: "Qué puedes hacer con Claude" });
    const block = screen.getByTestId("ai-can-do");
    expect(within(block).getAllByRole("listitem")).toHaveLength(4);
    expect(within(block).getByText(/Consultar tus métricas\. Por ejemplo: «¿Cómo van mis ventas este año\?»/)).toBeInTheDocument();
    expect(within(block).getByText("Deshacer una carga reciente, tuya o de tu equipo.")).toBeInTheDocument();
    expect(within(block).getByText("No cambia un valor que ya existe. Lo que carga queda marcado en Métricas como cargado desde una IA. CloudValley no verifica esos valores, revísalos.")).toBeInTheDocument();
    expect(within(block).getByText("No puede ver el Data Room, reportes ni tareas, crear métricas, ver métricas calculadas ni corregir valores ya cargados.")).toBeInTheDocument();
    expect(block.textContent).not.toMatch(/comprobante|memoria/i);
    expect(screen.getByRole("heading", { level: 2, name: "Conectar con Claude" })).toBeInTheDocument();
    expect(title).toBeInTheDocument();
  });

  it("Qué puedes hacer con Claude, miembro de startup: deshacer solo lo suyo", async () => {
    member();
    setup();
    const block = await screen.findByTestId("ai-can-do");
    expect(within(block).getByText("Deshacer una carga reciente tuya.")).toBeInTheDocument();
    expect(block.textContent).not.toMatch(/Si eres miembro/);
  });

  it("Qué puedes hacer con Claude, fondo: 3 puntos y su No puede, sin la nota de cargas ni Premium", async () => {
    h.auth = { ...h.auth, role: "investor", company_id: null, fund_id: "f1", fund_name: "Fondo Norte", is_owner: true };
    setup();
    await screen.findByRole("heading", { level: 2, name: "Qué puedes hacer con Claude" });
    const block = screen.getByTestId("ai-can-do");
    expect(within(block).getAllByRole("listitem")).toHaveLength(3);
    expect(within(block).getByText("Ver qué startups tienes conectadas.")).toBeInTheDocument();
    expect(within(block).getByText("No puede ver el Data Room, reportes ni tareas, ni métricas calculadas. Tampoco carga datos.")).toBeInTheDocument();
    expect(within(block).queryByText(/marcado/)).toBeNull();
  });

  // Fuente: shared/mcp_views.py TOOLS. Cada herramienta pertenece a un grupo de capacidades de la lista.
  it("inventario declarado: las viñetas de cada rol agrupan las herramientas que declaramos del servidor (no lo verifica)", () => {
    const TOOLS = {
      startup: ["company_metrics", "metric_dictionary", "load_values", "list_loads", "undo_load", "read_memory", "read_memory_entry", "view_pending", "propose_memory"],
      fund: ["connected_companies", "company_metrics", "metric_dictionary", "read_memory", "read_memory_entry", "view_pending", "propose_memory"],
    };
    const groups = {
      startup: [["company_metrics", "metric_dictionary"], ["load_values"], ["list_loads", "undo_load"], ["read_memory", "read_memory_entry", "view_pending", "propose_memory"]],
      fund: [["connected_companies"], ["company_metrics", "metric_dictionary"], ["read_memory", "read_memory_entry", "view_pending", "propose_memory"]],
    };
    for (const role of ["startup", "fund"] as const) {
      expect(groups[role].flat().sort()).toEqual([...TOOLS[role]].sort());
    }
    expect(memoryText.ai_can_do_startup(true)).toHaveLength(groups.startup.length);
    expect(memoryText.ai_can_do_fund).toHaveLength(groups.fund.length);
  });

  it("miembro con solo dueños: la causa va antes de la lista de capacidades y no hay bloque Conectar", async () => {
    member();
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [], owners_only: true }) });
    setup();
    const cause = await screen.findByText(/solo los dueños pueden conectar Claude/);
    const title = screen.getByRole("heading", { level: 2, name: "Qué puedes hacer con Claude" });
    expect(cause.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId("ai-address")).toBeNull();
    expect(screen.queryByRole("link", { name: /Abrir/ })).toBeNull();
    expect(screen.queryByText("Abre Configuración.")).toBeNull();
    expect(screen.queryByText(/Aún no|No tienes ninguna/)).toBeNull();
  });

  it("estado no disponible sin lista de capacidades; con error se muestra debajo de Reintentar; en carga solo el esqueleto", async () => {
    routes["mcp-connections-list"] = () => ({ status: 403, body: { code: "role_not_allowed" } });
    const un = setup();
    await screen.findByText(/Tu cuenta no puede conectar Claude/);
    un.unmount();
    routes["mcp-connections-list"] = () => ({ status: 503, body: { code: "check_failed" } });
    const er = setup();
    await screen.findByRole("alert");
    const retry = screen.getByRole("button", { name: "Reintentar" });
    const block = screen.getByTestId("ai-can-do");
    expect(retry.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    er.unmount();
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    setup();
    expect(screen.getByRole("status", { name: "Cargando tus conexiones" })).toBeInTheDocument();
    expect(screen.queryByTestId("ai-can-do")).toBeNull();
  });

  it("401 lleva al ingreso con next", async () => {
    routes["mcp-connections-list"] = () => ({ status: 401, body: {} });
    setup();
    expect(await screen.findByTestId("where")).toHaveTextContent("/login?next=%2Fsettings%2Fconexiones-ia");
  });

  it("vacío sin causa: una línea de vencimiento; el bloque Conectar ya dice qué hacer", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [] }) });
    setup();
    expect(await screen.findByText("Todavía no tienes conexiones activas. Cuando conectes Claude, la conexión aparecerá aquí. Las conexiones vencen: si Claude dejó de funcionar, vuelve a conectarlo.")).toBeInTheDocument();
    expect(screen.queryByText(/No tienes ninguna/)).toBeNull();
    expect(screen.getByText("Para probar, pregúntale: «¿Qué métricas tengo cargadas?»")).toBeInTheDocument();
    expect(screen.getByTestId("ai-address")).toHaveValue("https://mcp.example.test/mcp");
  });

  it("vacío de un fondo: la frase de prueba habla de startups conectadas", async () => {
    h.auth = { email: "ana@example.com", signOut: vi.fn(), role: "investor", company_id: null, fund_id: "f1", company_name: null, fund_name: "Fondo Norte", is_owner: true };
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [] }) });
    setup();
    expect(await screen.findByText(/«¿Qué startups tengo conectadas\?»/)).toBeInTheDocument();
    expect(screen.queryByText(/«¿Qué métricas tengo cargadas\?»/)).toBeNull();
  });

  it("fuera de la ruta, sin conexiones y organización no habilitada: no se ve", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [], org_enabled: false }) });
    const { container } = setup(false);
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    await waitFor(() => expect(container.querySelector("[data-testid='block-ai-connections']")).toBeNull());
  });

  it("1. global con conexiones: la fila dice En pausa (aun con plan en false) y conserva Desconectar", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ switch: false, entitlement: false }) });
    setup();
    expect(await screen.findByText(/Tus conexiones siguen guardadas, pero no funcionan mientras dure la pausa/)).toBeInTheDocument();
    expect(screen.getByText("En pausa")).toBeInTheDocument();
    expect(screen.queryByText("En pausa por el plan")).toBeNull();
    expect(screen.getByRole("button", { name: "Desconectar" })).toBeInTheDocument();
  });

  it("ningún texto del bloque dice organización, ni para startup ni para fondo", async () => {
    for (const role of ["user", "investor"]) {
      for (const over of [{ org_enabled: false }, { owners_only: null }, { connections: [] }, { owners_only: true }]) {
        h.auth = { role, company_id: role === "user" ? "c1" : null, fund_id: role === "investor" ? "f1" : null, company_name: null, fund_name: null, is_owner: false };
        routes["mcp-connections-list"] = () => ({ body: list(over) });
        const { container, unmount } = setup();
        await screen.findByRole("group", { name: "Conectar con Claude" });
        await waitFor(() => expect(container.textContent).toContain("Conectar con Claude"));
        expect(container.textContent).not.toMatch(/organizaci/i);
        unmount();
      }
    }
  });

  it("1. interruptor global apagado: solo la pausa, sin dirección ni interruptor del dueño", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ switch: false }) });
    setup();
    expect(await screen.findByText(/Usar Claude está en pausa por ahora/)).toBeInTheDocument();
    expect(screen.queryByTestId("ai-address")).toBeNull();
    expect(screen.queryByText("Quién puede conectar Claude")).toBeNull();
  });

  it("2. organización deshabilitada: texto, sin dirección, con la lista y el badge En pausa", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ org_enabled: false }) });
    setup();
    expect(await screen.findByText("Conectar con Claude todavía no está habilitado para tu startup. Si te interesa, escríbenos a team@cloudvalley.vc.")).toBeInTheDocument();
    expect(screen.queryByTestId("ai-address")).toBeNull();
    expect(screen.getByText("En pausa")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desconectar" })).toBeInTheDocument();
    // La dueña sigue viendo el interruptor.
    expect(screen.getByText("Quién puede conectar Claude")).toBeInTheDocument();
  });

  it("3. sin plan con conexiones: aviso, sin dirección, badge En pausa por el plan y Desconectar; la dueña ve Ver Tu plan", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ entitlement: false }) });
    setup();
    expect(await screen.findByText(/Claude no puede consultar ni cargar mientras tu plan no lo incluya/)).toBeInTheDocument();
    expect(screen.queryByTestId("ai-address")).toBeNull();
    expect(screen.getByText("En pausa por el plan")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desconectar" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver Tu plan" })).toHaveAttribute("href", "/plan");
  });

  it("3. sin plan, miembro: le dice que se lo comente al dueño", async () => {
    member();
    routes["mcp-connections-list"] = () => ({ body: list({ entitlement: false }) });
    setup();
    expect(await screen.findByText(/coméntaselo/)).toBeInTheDocument();
    expect(screen.queryByText("Quién puede conectar Claude")).toBeNull();
  });

  it("4. solo dueños y la persona es miembro: texto, sin dirección ni copiar, con su conexión en pausa", async () => {
    member();
    routes["mcp-connections-list"] = () => ({ body: list({ owners_only: true }) });
    setup();
    expect(await screen.findByText(/En tu startup, solo los dueños pueden conectar Claude/)).toBeInTheDocument();
    expect(screen.queryByTestId("ai-address")).toBeNull();
    expect(screen.queryByRole("button", { name: "Copiar dirección" })).toBeNull();
    expect(screen.getByText("En pausa")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desconectar" })).toBeInTheDocument();
  });

  it("4b. owners_only desconocido y miembro: aviso sobre la dirección, que sí se muestra", async () => {
    member();
    routes["mcp-connections-list"] = () => ({ body: list({ owners_only: null }) });
    setup();
    expect(await screen.findByText(/No pudimos confirmar si tu startup permite conectar/)).toBeInTheDocument();
    expect(screen.getByTestId("ai-address")).toBeInTheDocument();
  });

  it("5. normal: dirección, copiar, pasos y enlace del cliente; la conexión figura Conectada", async () => {
    setup();
    expect(await screen.findByTestId("ai-address")).toHaveValue("https://mcp.example.test/mcp");
    expect(screen.getByText("Abre Configuración.")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Abrir Claude/ });
    expect(link).toHaveAttribute("href", "https://claude.ai/settings");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.getByText("Conectada")).toBeInTheDocument();
    expect(screen.getByText(/Todavía no la usaste/)).toBeInTheDocument();
  });

  it("dirección null: error, sin dirección ni Copiar", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ direction: null }) });
    setup();
    expect(await screen.findByText(/No pudimos mostrar la dirección/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copiar dirección" })).toBeNull();
  });

  it("dirección que no es https: no se muestra ni se arma", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ direction: "http://mcp.example.test/mcp" }) });
    setup();
    expect(await screen.findByText(/No pudimos mostrar la dirección/)).toBeInTheDocument();
    expect(screen.queryByTestId("ai-address")).toBeNull();
  });

  it("un cliente que solo trae enlace muestra el botón y ninguna lista de pasos", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ clients: [{ name: "SoloEnlace", open_url: "https://claude.ai/settings", steps: [] }] }) });
    const { container } = setup();
    expect(await screen.findByRole("link", { name: /Abrir SoloEnlace/ })).toBeInTheDocument();
    expect(container.querySelector("ol")).toBeNull();
  });

  it("sin clientes: texto genérico", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ clients: [] }) });
    setup();
    expect(await screen.findByText(/Copia esta dirección y pégala en Claude para añadir CloudValley\./)).toBeInTheDocument();
  });

  it("open_url que no es https: no hay enlace", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ clients: [{ name: "X", open_url: "javascript:alert(1)", steps: ["Paso"] }] }) });
    setup();
    await screen.findByText("Paso");
    expect(screen.queryByRole("link", { name: /Abrir/ })).toBeNull();
  });
});

describe("copiar dirección", () => {
  it("éxito: el toast sale solo después de que el portapapeles responde", async () => {
    let resolve: () => void = () => undefined;
    const writeText = vi.fn(() => new Promise<void>((r) => (resolve = r)));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    setup();
    await click(await screen.findByRole("button", { name: "Copiar dirección" }));
    expect(writeText).toHaveBeenCalledWith("https://mcp.example.test/mcp");
    expect(h.toast.success).not.toHaveBeenCalled();
    await act(async () => resolve());
    expect(h.toast.success).toHaveBeenCalledWith("Dirección copiada.");
  });

  it("fallo: no hay éxito falso, avisa el error", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    setup();
    await click(await screen.findByRole("button", { name: "Copiar dirección" }));
    expect(h.toast.success).not.toHaveBeenCalled();
    expect(h.toast.error).toHaveBeenCalledWith("No pudimos copiar la dirección. Selecciónala y cópiala a mano.");
  });

  it("sin API de portapapeles: tampoco hay éxito falso", async () => {
    vi.stubGlobal("navigator", {});
    setup();
    await click(await screen.findByRole("button", { name: "Copiar dirección" }));
    expect(h.toast.success).not.toHaveBeenCalled();
    expect(h.toast.error).toHaveBeenCalled();
  });
});

describe("Desconectar", () => {
  const open = async () => {
    const button = await screen.findByRole("button", { name: "Desconectar" });
    button.focus();
    await click(button);
    return { button, dialog: await screen.findByRole("alertdialog") };
  };

  it("éxito: pide confirmar, envía el id, relee la lista y la fila sale", async () => {
    let revoked = false;
    routes["mcp-connection-revoke"] = () => {
      revoked = true;
      return { body: { revoked: true } };
    };
    routes["mcp-connections-list"] = () => ({ body: list({ connections: revoked ? [] : [conn("conn_1")] }) });
    setup();
    const { dialog } = await open();
    expect(dialog).toHaveTextContent("Desconectar la conexión que se identifica como «Claude»");
    await click(within(dialog).getByRole("button", { name: "Desconectar" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Desconectamos esta conexión."));
    expect(posts()).toEqual(['POST mcp-connection-revoke {"connection_id":"conn_1"}']);
    expect(await screen.findByText("Todavía no tienes conexiones activas. Cuando conectes Claude, la conexión aparecerá aquí. Las conexiones vencen: si Claude dejó de funcionar, vuelve a conectarlo.")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("cancelar: no escribe y el foco vuelve al botón que abrió el diálogo", async () => {
    setup();
    const { button, dialog } = await open();
    await click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(posts()).toEqual([]);
    await waitFor(() => expect(button).toHaveFocus());
    expect(button).not.toBeDisabled();
  });

  it("404 connection_not_available con el id ya fuera de la lista: avisa que ya no figura", async () => {
    routes["mcp-connection-revoke"] = () => ({ status: 404, body: { code: "connection_not_available" } });
    let n = 0;
    routes["mcp-connections-list"] = () => ({ body: list({ connections: n++ === 0 ? [conn("conn_1")] : [] }) });
    setup();
    const { dialog } = await open();
    await click(within(dialog).getByRole("button", { name: "Desconectar" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Esta conexión ya no figura en tu lista. Actualizamos la lista."));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("404 connection_not_available con el id todavía en la lista: error en el diálogo", async () => {
    routes["mcp-connection-revoke"] = () => ({ status: 404, body: { code: "connection_not_available" } });
    setup();
    const { dialog } = await open();
    await click(within(dialog).getByRole("button", { name: "Desconectar" }));
    expect(await within(await screen.findByRole("alertdialog")).findByRole("alert")).toHaveTextContent("No pudimos desconectar esta conexión. Prueba de nuevo.");
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("503: error con el diálogo abierto y sin éxito falso", async () => {
    routes["mcp-connection-revoke"] = () => ({ status: 503, body: { code: "temporarily_unavailable" } });
    setup();
    const { dialog } = await open();
    await click(within(dialog).getByRole("button", { name: "Desconectar" }));
    expect(await within(await screen.findByRole("alertdialog")).findByRole("alert")).toHaveTextContent("No pudimos desconectar esta conexión.");
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("401: lleva al ingreso", async () => {
    routes["mcp-connection-revoke"] = () => ({ status: 401, body: { code: "session_inactive" } });
    setup();
    const { dialog } = await open();
    await click(within(dialog).getByRole("button", { name: "Desconectar" }));
    expect(await screen.findByTestId("where")).toHaveTextContent("/login?next=%2Fsettings%2Fconexiones-ia");
  });
});

describe("Quién puede conectar", () => {
  it("el miembro no ve el interruptor", async () => {
    member();
    setup();
    await screen.findByTestId("ai-address");
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("pasar a Solo los dueños: confirma, guarda, relee y avisa; antes no se mueve", async () => {
    let value = false;
    routes["mcp-set-owners-only"] = (init) => {
      value = JSON.parse(String(init?.body)).value;
      return { body: { owners_only: value } };
    };
    routes["mcp-connections-list"] = () => ({ body: list({ owners_only: value }) });
    setup();
    const sw = await screen.findByRole("radio", { name: "Solo los dueños" });
    expect(sw).not.toBeChecked();
    await click(sw);
    expect(sw).not.toBeChecked();
    const dialog = await screen.findByRole("alertdialog");
    expect(posts()).toEqual([]);
    await click(within(dialog).getByRole("button", { name: "Permitir solo a los dueños" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Guardamos quién puede conectar Claude."));
    expect(posts()).toEqual(['POST mcp-set-owners-only {"value":true}']);
    await waitFor(() => expect(screen.getByRole("radio", { name: "Solo los dueños" })).toBeChecked());
    expect(screen.getByText(/no funcionan\. Si eliges Todas las personas/)).toBeInTheDocument();
  });

  it("volver a Todas las personas: sin confirmación", async () => {
    let value = true;
    routes["mcp-set-owners-only"] = (init) => {
      value = JSON.parse(String(init?.body)).value;
      return { body: { owners_only: value } };
    };
    routes["mcp-connections-list"] = () => ({ body: list({ owners_only: value }) });
    setup();
    expect(await screen.findByRole("radio", { name: "Solo los dueños" })).toBeChecked();
    const all = screen.getByRole("radio", { name: "Todas las personas de Acme SA" });
    expect(all).not.toBeChecked();
    await click(all);
    await waitFor(() => expect(posts()).toEqual(['POST mcp-set-owners-only {"value":false}']));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("si otra dueña ya lo cambió: no se envía nada y se dice", async () => {
    let n = 0;
    routes["mcp-connections-list"] = () => ({ body: list({ owners_only: n++ === 0 ? false : true }) });
    setup();
    await click(await screen.findByRole("radio", { name: "Solo los dueños" }));
    await click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Permitir solo a los dueños" }));
    expect(await screen.findByText("Ya estaba así: otra persona dueña lo cambió hace poco.")).toBeInTheDocument();
    expect(posts()).toEqual([]);
  });

  it("429 rate_limited: texto de demasiados cambios y el interruptor no se mueve", async () => {
    routes["mcp-set-owners-only"] = () => ({ status: 429, body: { code: "rate_limited" } });
    setup();
    await click(await screen.findByRole("radio", { name: "Solo los dueños" }));
    await click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Permitir solo a los dueños" }));
    expect(await screen.findByText("Hiciste demasiados cambios seguidos. Prueba de nuevo en un rato.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Solo los dueños" })).not.toBeChecked();
  });

  it("403 not_allowed: error de guardado", async () => {
    routes["mcp-set-owners-only"] = () => ({ status: 403, body: { code: "not_allowed" } });
    setup();
    await click(await screen.findByRole("radio", { name: "Solo los dueños" }));
    await click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Permitir solo a los dueños" }));
    expect(await screen.findByText("No pudimos guardar el cambio. Prueba de nuevo.")).toBeInTheDocument();
  });

  it("sin sesión reciente: muestra el panel Volver a entrar y no cambia nada", async () => {
    routes["mcp-set-owners-only"] = () => ({ status: 401, body: { code: "reauth_required" } });
    setup();
    await click(await screen.findByRole("radio", { name: "Solo los dueños" }));
    await click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Permitir solo a los dueños" }));
    const panel = await screen.findByTestId("memory-reauth");
    expect(panel).toHaveTextContent("Confirma que eres tú");
    expect(screen.getByRole("radio", { name: "Solo los dueños" })).not.toBeChecked();
    routes["request-magic-link"] = () => ({ body: {} });
    await click(within(panel).getByRole("button", { name: "Confirmar que soy yo" }));
    // Envía el enlace desde la misma pantalla: no navega a Login (con sesión abierta, Login rebota y el pedido vuelve a empezar).
    const sent = calls.find((c) => c.startsWith("POST request-magic-link"));
    expect(JSON.parse(sent!.replace("POST request-magic-link ", ""))).toEqual({ email: "ana@example.com", next: "/settings/conexiones-ia" });
    expect(await within(panel).findByText(/Te enviamos un enlace a ana@example\.com/)).toBeInTheDocument();
    expect(screen.queryByTestId("where")).toBeNull();
  });

  it("owners_only null: solo el aviso, sin opción marcada", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ owners_only: null }) });
    setup();
    expect(await screen.findByText("No pudimos leer quién puede conectar Claude. Prueba de nuevo en unos minutos.")).toBeInTheDocument();
    const [all, owners] = [screen.getByRole("radio", { name: "Todas las personas de Acme SA" }), screen.getByRole("radio", { name: "Solo los dueños" })];
    expect(all).not.toBeChecked();
    expect(owners).not.toBeChecked();
    // Usable: la dueña puede fijar la regla aunque la lectura haya fallado.
    let sent: unknown = null;
    routes["mcp-set-owners-only"] = (init) => {
      sent = JSON.parse(String(init?.body));
      return { body: { owners_only: false } };
    };
    await click(all);
    await waitFor(() => expect(sent).toEqual({ value: false }));
  });

  it("opciones: marca Todas cuando owners_only es false y Solo los dueños cuando es true", async () => {
    setup();
    expect(await screen.findByRole("radio", { name: "Todas las personas de Acme SA" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Solo los dueños" })).not.toBeChecked();
    expect(screen.getByText("Cada persona conecta Claude con su cuenta. Quien lo conecta tiene permiso para cargar valores desde Claude.")).toBeInTheDocument();
  });

  it("volver a Todas las personas: la región aria-live dice Guardando… mientras espera al servidor", async () => {
    let release: () => void = () => undefined;
    routes["mcp-connections-list"] = () => ({ body: list({ owners_only: true }) });
    const base = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => (String(url).endsWith("mcp-set-owners-only") ? new Promise<Response>((r) => (release = () => r(new Response("{}", { status: 200 })))) : base(url, init))));
    setup();
    await click(await screen.findByRole("radio", { name: "Todas las personas de Acme SA" }));
    await waitFor(() => expect(document.querySelector("[aria-live='polite']")).toHaveTextContent("Guardando…"));
    expect(screen.getByRole("radio", { name: "Solo los dueños" })).toBeChecked();
    await act(async () => release());
  });

  it("encabezados: Conectar con Claude, Qué puedes hacer, Tus conexiones y Quién puede conectar, con el mismo nivel", async () => {
    setup();
    expect(await screen.findByRole("heading", { level: 2, name: "Conectar con Claude" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Quién puede conectar Claude" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Tus conexiones" })).toBeInTheDocument();
  });

  it("el diálogo de Solo los dueños usa su propio rótulo mientras guarda", async () => {
    let release: () => void = () => undefined;
    routes["mcp-set-owners-only"] = () => ({ body: { owners_only: true } });
    const base = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => (String(url).endsWith("mcp-set-owners-only") ? new Promise<Response>((r) => (release = () => r(new Response("{}", { status: 200 })))) : base(url, init))));
    setup();
    await click(await screen.findByRole("radio", { name: "Solo los dueños" }));
    await click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Permitir solo a los dueños" }));
    expect(await within(screen.getByRole("alertdialog")).findByRole("button", { name: "Guardando…" })).toBeInTheDocument();
    await act(async () => release());
  });
});

describe("texto de terceros", () => {
  it("cliente, nombre y pasos con HTML o caracteres de dirección se ven como texto plano", async () => {
    routes["mcp-connections-list"] = () => ({
      body: list({
        connections: [conn("conn_1", { client: "<img src=x onerror=alert(1)>‮evil" })],
        clients: [{ name: "<b>Bold</b>⁦", open_url: "https://claude.ai/x", steps: ["<script>alert(1)</script>\u0007 listo"] }],
      }),
    });
    const { container } = setup();
    await screen.findByText(/<script>alert\(1\)<\/script>/);
    expect(container.querySelector("img, script, b")).toBeNull();
    expect(container.textContent).toContain("<img src=x onerror=alert(1)>�evil");
    expect(container.textContent).toContain("<b>Bold</b>�");
    expect(container.textContent).toContain("alert(1)</script>� listo");
    expect(/[\u202A-\u202E\u2066-\u2069]/.test(container.textContent ?? "")).toBe(false);
    expect(container.textContent).not.toContain(String.fromCharCode(7));
    // El nombre declarado va dentro de <bdi> y nunca en un title o tooltip.
    expect(container.querySelector("bdi")).not.toBeNull();
    expect(container.querySelector("[title*='img']")).toBeNull();
  });

  it("cliente sin nombre o sin nada que hacer: no se dibuja el bloque de pasos", async () => {
    routes["mcp-connections-list"] = () =>
      ({ body: list({
        clients: [
          { name: "", open_url: "https://claude.ai/x", steps: ["Paso huérfano"] },
          { name: "Sin pasos ni enlace", open_url: "http://inseguro.test", steps: [] },
        ],
      }) });
    setup();
    expect(await screen.findByText(/Copia esta dirección y pégala en Claude para añadir CloudValley\./)).toBeInTheDocument();
    expect(screen.queryByText("Paso huérfano")).toBeNull();
    expect(screen.queryByText(/Sin pasos ni enlace/)).toBeNull();
  });

  it("cliente solo con enlace válido y nombre: se dibuja con su enlace", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ clients: [{ name: "Solo enlace", open_url: "https://claude.ai/x", steps: [] }] }) });
    setup();
    expect(await screen.findByRole("link", { name: /Abrir Solo enlace/ })).toBeInTheDocument();
  });

  it("desconectar una conexión sin nombre: el título del diálogo no inventa comillas", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [conn("conn_1", { client: "" })] }) });
    setup();
    await click(await screen.findByRole("button", { name: "Desconectar" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Desconectar una conexión sin nombre");
  });

  it("nombre vacío: Conexión sin nombre", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [conn("conn_1", { client: "" })] }) });
    setup();
    expect(await screen.findByText("Conexión sin nombre")).toBeInTheDocument();
  });
});
