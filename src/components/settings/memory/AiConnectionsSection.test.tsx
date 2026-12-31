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
    expect(screen.getByRole("status", { name: "Cargando las conexiones de IA" })).toBeInTheDocument();
  });

  it("error por la ruta: alerta y Reintentar vuelve a pedir", async () => {
    routes["mcp-connections-list"] = () => ({ status: 503, body: { code: "check_failed" } });
    setup();
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar tus conexiones de IA. Prueba de nuevo.");
    routes["mcp-connections-list"] = () => ({ body: list() });
    await click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Cómo agregarla en", { exact: false })).toBeInTheDocument();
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
    expect(await screen.findByText(/Tu cuenta no puede conectar una IA por ahora\. Si crees que es un error, escríbenos a/)).toBeInTheDocument();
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
    expect(await screen.findByText(/Tu cuenta no puede conectar una IA por ahora/)).toBeInTheDocument();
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
    expect(await screen.findByText("No pudimos cargar tus conexiones de IA. Prueba de nuevo.")).toBeInTheDocument();
    const before = calls.length;
    await click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
  });

  it("sin plan y miembro de un fondo: el texto nombra la entidad correcta", async () => {
    h.auth = { ...h.auth, role: "investor", company_id: null, fund_id: "f1", fund_name: "Fondo Norte", is_owner: false };
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [], org_enabled: false }) });
    setup();
    expect(await screen.findByText(/Conectar una IA todavía no está habilitado para tu fondo/)).toBeInTheDocument();
  });

  it("sin plan y miembro de una startup: el texto dice dueño de tu startup, sin botón Abrir", async () => {
    member();
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [], entitlement: false }) });
    setup();
    expect(await screen.findByText("El plan lo gestiona el dueño de tu startup. Si te interesa, coméntaselo.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Abrir/ })).toBeNull();
  });

  it("sin plan, sin conexiones: solo la frase de causa, sin vacío ni 'siguen guardadas'", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [], entitlement: false }) });
    const { container } = setup();
    expect(await screen.findByText("Conectar una IA no está incluido en tu plan por ahora.")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/No tienes ninguna IA conectada/);
    expect(container.textContent).not.toMatch(/Si tu IA dejó de funcionar/);
    expect(container.textContent).not.toMatch(/siguen guardadas/);
  });

  it("plan vencido con conexiones: el dueño conserva el texto; el miembro no promete deshacer lo ajeno; con solo dueños no menciona deshacer", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ entitlement: false }) });
    const owner = setup();
    expect(await screen.findByText(/pero sí deshacer las cargas que hiciste con ella\.$/)).toBeInTheDocument();
    owner.unmount();
    member();
    const m = setup();
    expect(await screen.findByText(/pero sí deshacer las cargas que hiciste con ella en las últimas 72 horas\./)).toBeInTheDocument();
    m.unmount();
    routes["mcp-connections-list"] = () => ({ body: list({ entitlement: false, owners_only: true }) });
    setup();
    const cause = await screen.findByText("Tus conexiones siguen guardadas, pero no funcionan mientras tu plan no lo incluya.");
    expect(cause.textContent).not.toMatch(/deshacer/i);
    expect(screen.queryByText(/pero sí deshacer/)).toBeNull();
  });

  it("organización deshabilitada, sin conexiones: solo la frase de causa", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [], org_enabled: false }) });
    const { container } = setup();
    expect(await screen.findByText(/Conectar una IA todavía no está habilitado para tu startup/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/No tienes ninguna IA conectada/);
    expect(container.textContent).not.toMatch(/Si tu IA dejó de funcionar/);
  });

  it("sin clientes con enlace no se menciona el botón Abrir; sin clientes se da la dirección una sola vez", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ clients: [] }) });
    const { container } = setup();
    expect(await screen.findByText(/Copia esta dirección y pégala en tu IA para añadir CloudValley/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Usa el botón Abrir/);
    expect(container.textContent?.match(/copia esta dirección/gi)).toHaveLength(1);
  });

  it("con un cliente con enlace sí se explica el botón Abrir", async () => {
    setup();
    expect(await screen.findByText(/Usa el botón Abrir/)).toBeInTheDocument();
  });

  it("Qué puede hacer una IA conectada, startup: 4 puntos, nota de origen y No puede, antes de Conectar una IA", async () => {
    setup();
    const title = await screen.findByRole("heading", { level: 3, name: "Qué puede hacer una IA conectada" });
    const block = screen.getByTestId("ai-can-do");
    expect(within(block).getAllByRole("listitem")).toHaveLength(4);
    expect(within(block).getByText(/Consultar tus métricas por mes\. Por ejemplo: «¿Cómo evolucionaron mis ventas/)).toBeInTheDocument();
    expect(within(block).getByText("Deshacer una carga que hiciste desde tu IA, o la de un miembro de tu equipo si pasaron menos de 72 horas.")).toBeInTheDocument();
    expect(within(block).getByText("No cambia un valor que ya existe. Lo que carga queda marcado en Métricas como cargado desde una IA. CloudValley no verifica esos valores, así que revísalos.")).toBeInTheDocument();
    expect(within(block).getByText("No puede ver archivos del Data Room, reportes ni tareas, crear métricas, ver las fórmulas o los resultados de tus métricas calculadas, ni corregir valores ya cargados.")).toBeInTheDocument();
    expect(block.textContent).not.toMatch(/comprobante/i);
    const connect = screen.getByRole("heading", { level: 3, name: "Conectar una IA" });
    expect(title.compareDocumentPosition(connect) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("Qué puede hacer una IA conectada, miembro de startup: deshacer solo lo suyo, dentro de 72 horas", async () => {
    member();
    setup();
    const block = await screen.findByTestId("ai-can-do");
    expect(within(block).getByText("Deshacer una carga que hiciste desde tu IA, si pasaron menos de 72 horas.")).toBeInTheDocument();
    expect(block.textContent).not.toMatch(/Si eres miembro/);
  });

  it("Qué puede hacer una IA conectada, fondo: 3 puntos y su No puede, sin la nota de cargas", async () => {
    h.auth = { ...h.auth, role: "investor", company_id: null, fund_id: "f1", fund_name: "Fondo Norte", is_owner: true };
    setup();
    await screen.findByRole("heading", { level: 3, name: "Qué puede hacer una IA conectada" });
    const block = screen.getByTestId("ai-can-do");
    expect(within(block).getAllByRole("listitem")).toHaveLength(3);
    expect(within(block).getByText("Ver qué startups tienes conectadas.")).toBeInTheDocument();
    expect(within(block).getByText("No puede ver archivos del Data Room, reportes ni tareas, ni los resultados de las métricas calculadas. Tampoco carga datos.")).toBeInTheDocument();
    expect(within(block).queryByText(/marcado como cargado/)).toBeNull();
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
    const cause = await screen.findByText(/solo los dueños pueden conectar una IA/);
    const title = screen.getByRole("heading", { level: 3, name: "Qué puede hacer una IA conectada" });
    expect(cause.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Conectar una IA" })).toBeNull();
    expect(screen.queryByText(/No tienes ninguna IA conectada/)).toBeNull();
  });

  it("estado no disponible sin lista de capacidades; con error se muestra debajo de Reintentar; en carga solo el esqueleto", async () => {
    routes["mcp-connections-list"] = () => ({ status: 403, body: { code: "role_not_allowed" } });
    const un = setup();
    await screen.findByText(/Tu cuenta no puede conectar una IA/);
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
    expect(screen.getByRole("status", { name: "Cargando las conexiones de IA" })).toBeInTheDocument();
    expect(screen.queryByTestId("ai-can-do")).toBeNull();
  });

  it("401 lleva al ingreso con next", async () => {
    routes["mcp-connections-list"] = () => ({ status: 401, body: {} });
    setup();
    expect(await screen.findByTestId("where")).toHaveTextContent("/login?next=%2Fsettings%2Fconexiones-ia");
  });

  it("vacío sin causa: dice que no hay, da el primer paso y avisa que las conexiones vencen", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [] }) });
    setup();
    expect(await screen.findByText("No tienes ninguna IA conectada a Acme SA.")).toBeInTheDocument();
    expect(screen.getByText("Las conexiones vencen. Si tu IA dejó de funcionar, vuelve a conectarla aquí.")).toBeInTheDocument();
    expect(screen.getByText("Para empezar: usa Abrir o copia la dirección, pégala en tu IA, permite el acceso y pídele algo, por ejemplo «¿Qué métricas tengo cargadas?»")).toBeInTheDocument();
    expect(screen.getByTestId("ai-address")).toHaveTextContent("https://mcp.example.test/mcp");
  });

  it("vacío de un fondo: el primer paso habla de startups conectadas", async () => {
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
        await screen.findByRole("group", { name: "Conexiones de IA" });
        await waitFor(() => expect(container.textContent).toContain("Conexiones de IA"));
        expect(container.textContent).not.toMatch(/organizaci/i);
        unmount();
      }
    }
  });

  it("1. interruptor global apagado: solo la pausa, sin dirección ni interruptor del dueño", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ switch: false }) });
    setup();
    expect(await screen.findByText(/Usar una IA conectada está en pausa por ahora/)).toBeInTheDocument();
    expect(screen.queryByTestId("ai-address")).toBeNull();
    expect(screen.queryByText("Quién puede conectar una IA")).toBeNull();
  });

  it("2. organización deshabilitada: texto, sin dirección, con la lista y el badge En pausa", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ org_enabled: false }) });
    setup();
    expect(await screen.findByText("Conectar una IA todavía no está habilitado para tu startup. Si te interesa, escríbenos a team@cloudvalley.vc.")).toBeInTheDocument();
    expect(screen.queryByTestId("ai-address")).toBeNull();
    expect(screen.getByText("En pausa")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desconectar" })).toBeInTheDocument();
    // La dueña sigue viendo el interruptor.
    expect(screen.getByText("Quién puede conectar una IA")).toBeInTheDocument();
  });

  it("3. sin plan: texto, sin dirección, badge En pausa por el plan; la dueña ve el enlace a Tu plan", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ entitlement: false }) });
    setup();
    expect(await screen.findByText(/Mientras tu plan no lo incluya, tu IA no puede consultar ni cargar/)).toBeInTheDocument();
    expect(screen.queryByTestId("ai-address")).toBeNull();
    expect(screen.getByText("En pausa por el plan")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Puedes ver qué incluye cada plan en Tu plan." })).toHaveAttribute("href", "/plan");
  });

  it("3. sin plan, miembro: le dice que se lo comente al dueño", async () => {
    member();
    routes["mcp-connections-list"] = () => ({ body: list({ entitlement: false }) });
    setup();
    expect(await screen.findByText(/coméntaselo/)).toBeInTheDocument();
    expect(screen.queryByText("Quién puede conectar una IA")).toBeNull();
  });

  it("4. solo dueños y la persona es miembro: texto, sin dirección ni copiar, con su conexión en pausa", async () => {
    member();
    routes["mcp-connections-list"] = () => ({ body: list({ owners_only: true }) });
    setup();
    expect(await screen.findByText(/En tu startup, solo los dueños pueden conectar una IA/)).toBeInTheDocument();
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
    expect(await screen.findByTestId("ai-address")).toHaveTextContent("Dirección para tu IA: https://mcp.example.test/mcp");
    expect(screen.getByText("Cómo agregarla en", { exact: false })).toHaveTextContent("Cómo agregarla en Claude");
    expect(screen.getByText("Abre Configuración.")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Abrir Claude" });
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

  it("un cliente que solo trae enlace no muestra el título de pasos que no existen", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ clients: [{ name: "SoloEnlace", open_url: "https://claude.ai/settings", steps: [] }] }) });
    setup();
    expect(await screen.findByRole("link", { name: "Abrir SoloEnlace" })).toBeInTheDocument();
    expect(screen.queryByText("Cómo agregarla en", { exact: false })).toBeNull();
  });

  it("sin clientes: texto genérico", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ clients: [] }) });
    setup();
    expect(await screen.findByText(/Copia esta dirección y pégala en tu IA para añadir CloudValley\./)).toBeInTheDocument();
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
    expect(dialog).toHaveTextContent("Desconectar la IA que se identifica como «Claude»");
    await click(within(dialog).getByRole("button", { name: "Desconectar" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Desconectamos esta IA."));
    expect(posts()).toEqual(['POST mcp-connection-revoke {"connection_id":"conn_1"}']);
    expect(await screen.findByText("No tienes ninguna IA conectada a Acme SA.")).toBeInTheDocument();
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
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Esta IA ya no figura entre tus conexiones. Actualizamos la lista."));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("404 connection_not_available con el id todavía en la lista: error en el diálogo", async () => {
    routes["mcp-connection-revoke"] = () => ({ status: 404, body: { code: "connection_not_available" } });
    setup();
    const { dialog } = await open();
    await click(within(dialog).getByRole("button", { name: "Desconectar" }));
    expect(await within(await screen.findByRole("alertdialog")).findByRole("alert")).toHaveTextContent("No pudimos desconectar esta IA. Prueba de nuevo.");
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("503: error con el diálogo abierto y sin éxito falso", async () => {
    routes["mcp-connection-revoke"] = () => ({ status: 503, body: { code: "temporarily_unavailable" } });
    setup();
    const { dialog } = await open();
    await click(within(dialog).getByRole("button", { name: "Desconectar" }));
    expect(await within(await screen.findByRole("alertdialog")).findByRole("alert")).toHaveTextContent("No pudimos desconectar esta IA.");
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
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Guardamos quién puede conectar una IA."));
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
    expect(await screen.findByText("No pudimos leer quién puede conectar una IA. Prueba de nuevo en unos minutos.")).toBeInTheDocument();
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
    expect(screen.getByText("Cada persona conecta su propia IA con su cuenta. Quien la conecta también tiene permiso para cargar valores desde su IA.")).toBeInTheDocument();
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

  it("encabezados: Conectar una IA y Quién puede conectar una IA, con el mismo nivel", async () => {
    setup();
    expect(await screen.findByRole("heading", { level: 3, name: "Conectar una IA" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Quién puede conectar una IA" })).toBeInTheDocument();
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
    expect(await screen.findByText(/Copia esta dirección y pégala en tu IA para añadir CloudValley\./)).toBeInTheDocument();
    expect(screen.queryByText("Paso huérfano")).toBeNull();
    expect(screen.queryByText(/Sin pasos ni enlace/)).toBeNull();
  });

  it("cliente solo con enlace válido y nombre: se dibuja con su enlace", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ clients: [{ name: "Solo enlace", open_url: "https://claude.ai/x", steps: [] }] }) });
    setup();
    expect(await screen.findByRole("link", { name: "Abrir Solo enlace" })).toBeInTheDocument();
  });

  it("desconectar una IA sin nombre: el título del diálogo no inventa comillas", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [conn("conn_1", { client: "" })] }) });
    setup();
    await click(await screen.findByRole("button", { name: "Desconectar" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Desconectar una IA sin nombre");
  });

  it("nombre vacío: Una IA sin nombre", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [conn("conn_1", { client: "" })] }) });
    setup();
    expect(await screen.findByText("Una IA sin nombre")).toBeInTheDocument();
  });
});
