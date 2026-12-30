import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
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

  it("403 role_not_allowed (admin): no se ve nada", async () => {
    routes["mcp-connections-list"] = () => ({ status: 403, body: { code: "role_not_allowed" } });
    const { container } = setup();
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    await waitFor(() => expect(container.querySelector("[data-testid='block-ai-connections']")).toBeNull());
  });

  it("401 lleva al ingreso con next", async () => {
    routes["mcp-connections-list"] = () => ({ status: 401, body: {} });
    setup();
    expect(await screen.findByTestId("where")).toHaveTextContent("/login?next=%2Fsettings%2Fconexiones-ia");
  });

  it("vacío: dice que no hay conexiones y, debajo, la dirección", async () => {
    routes["mcp-connections-list"] = () => ({ body: list({ connections: [] }) });
    setup();
    expect(await screen.findByText("No tienes ninguna IA conectada a Acme SA.")).toBeInTheDocument();
    expect(screen.getByText(/Si tu IA dejó de funcionar/)).toBeInTheDocument();
    expect(screen.getByTestId("ai-address")).toHaveTextContent("https://mcp.example.test/mcp");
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
    expect(await screen.findByText(/Agrega esta dirección como conector en tu IA\./)).toBeInTheDocument();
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
    expect(screen.getByText("Cada persona conecta su propia IA con su cuenta.")).toBeInTheDocument();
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
    expect(await screen.findByText(/Agrega esta dirección como conector en tu IA\./)).toBeInTheDocument();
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
