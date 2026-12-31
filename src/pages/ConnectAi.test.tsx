import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import * as consent from "@/lib/mcpConsent";
import ConnectAi from "./ConnectAi";

const h = vi.hoisted(() => ({ auth: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => h.auth, REQUEST_MAGIC_LINK_URL: "https://api.test/request-magic-link" }));

const TX = "0123456789abcdef0123456789abcdef";
const ACCESS = "https://mcp.test";
const API = "https://api.cloudvalley.vc";
const BIND = "bind-secret-token";
const TICKET = "ticket-secret-value";
const REDIRECT = "https://claude.example/callback?code=abc&state=s";

type Reply = { status?: number; body?: unknown } | "network";
type Call = { method: string; path: string; url: string; init?: RequestInit };
let routes: Record<string, (init?: RequestInit) => Reply>;
let calls: Call[];
let navigate: ReturnType<typeof vi.spyOn>;

const info = (over: Record<string, unknown> = {}) => ({
  client_name: "Claude",
  org_kind: "startup",
  org_name: "Acme SA",
  role: "owner",
  is_owner: true,
  reauth_required: false,
  expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
  connection_expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  replaces_existing: false,
  limit_connections: false,
  ...over,
});
const okRoutes = () => ({
  "GET /authorize/check": () => ({ body: { result: "ok", bind_token: BIND } }),
  "GET /mcp-consent-info": () => ({ body: info() }),
  "POST /mcp-consent-decide": () => ({ body: { ticket: TICKET } }),
  "POST /authorize/complete": () => ({ body: { redirect_to: REDIRECT } }),
  "POST /authorize/deny": () => ({ body: { redirect_to: "https://claude.example/callback?error=access_denied" } }),
});
const path = (n: number) => `${calls[n].method} ${calls[n].path}`;
const header = (c: Call, name: string) => (c.init?.headers as Record<string, string>)[name];

function LoginMarker() {
  const l = useLocation();
  return <p data-testid="login">{l.pathname + l.search}</p>;
}
const mount = (entry = `/conectar-ia/${TX}`) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/conectar-ia/:txId" element={<ConnectAi />} />
        <Route path="/login" element={<LoginMarker />} />
        <Route path="*" element={<p>otra ruta</p>} />
      </Routes>
    </MemoryRouter>,
  );
const settle = async () => void (await act(async () => void (await new Promise((r) => setTimeout(r, 0)))));
const click = async (el: Element) => void (await act(async () => void fireEvent.click(el)));
const allowButton = () => screen.queryByRole("button", { name: /^Permitir a / });
const actionLabels = () => [...document.querySelectorAll("a, button")].map((e) => e.textContent?.trim());

beforeEach(() => {
  vi.stubEnv("VITE_MCP_ACCESS_ORIGIN", ACCESS);
  h.auth = {
    user: { id: "u", email: "ana@example.com" },
    loading: false,
    role: "user",
    is_owner: true,
    email: "ana@example.com",
    refreshSession: vi.fn(async () => true),
    signOut: vi.fn(),
  };
  calls = [];
  routes = okRoutes();
  navigate = vi.spyOn(consent, "navigateTo").mockImplementation(() => undefined);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(String(url));
      const method = init?.method ?? "GET";
      calls.push({ method, path: u.pathname, url: String(url), init });
      const r = (routes[`${method} ${u.pathname}`] ?? (() => ({ status: 404, body: {} })))(init);
      if (r === "network") throw new TypeError("network");
      return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Permitir: sesión y orden de llamadas", () => {
  it("sin sesión lleva a /login conservando la ruta en next y no llama a nada", async () => {
    h.auth = { user: null, loading: false };
    mount();
    expect(screen.getByTestId("login").textContent).toBe(`/login?next=${encodeURIComponent(`/conectar-ia/${TX}`)}`);
    expect(calls).toHaveLength(0);
  });

  it("orden fijo: check con cookie, consent-info con X-CV-Bind y recién después se pinta Permitir", async () => {
    mount();
    expect(screen.getByRole("status")).toHaveTextContent("Verificando el pedido de conexión de IA…");
    expect(allowButton()).toBeNull();
    await settle();
    expect(calls.map((_, i) => path(i))).toEqual(["GET /authorize/check", "GET /mcp-consent-info"]);
    expect(calls[0].init?.credentials).toBe("include");
    expect(calls[0].url).toBe(`${ACCESS}/authorize/check?tx=${TX}`);
    expect(header(calls[1], "X-CV-Bind")).toBe(BIND);
    expect(calls[1].url).toBe(`${API}/mcp-consent-info?tx=${TX}`);
    expect(screen.getByRole("heading", { name: "Conectar Claude con CloudValley" })).toBeInTheDocument();
    expect(allowButton()).toBeInTheDocument();
  });

  it("contenido: quién, qué podrá, otras apps, duración, sin línea de fondo ni de reemplazo", async () => {
    mount();
    await settle();
    expect(screen.getByText("Entras como ana@example.com y conectas Acme SA, tu startup, como Dueño.")).toBeInTheDocument();
    expect(screen.getByText(/^Podrá: consultar las métricas y la memoria de tu startup/)).toBeInTheDocument();
    // El MCP carga valores (D224): la pantalla de consentimiento no puede decir que no. Una startup sí carga; lo que no puede es cambiar fórmulas.
    expect(screen.getByText(/cargar valores de tus métricas; una carga reciente la puedes deshacer desde tu IA/)).toBeInTheDocument();
    expect(screen.getByText(/No podrá: cambiar fórmulas ni ver datos de otras startups\./)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/No podrá: cargar valores/);
    expect(screen.getByText(/Claude puede llevar lo que lea de CloudValley a otras apps/)).toBeInTheDocument();
    expect(screen.getByText(/La conexión dura 30 días, aunque cierres sesión en CloudValley\. Puedes desconectar Claude en Configuración\./)).toBeInTheDocument();
    expect(screen.queryByText(/Ya tienes Claude conectado/)).toBeNull();
    expect(screen.queryByText(/Lo que tu fondo anote/)).toBeNull();
    expect(document.body.textContent).not.toMatch(/[—–!]/);
  });

  it("miembro de un fondo que reemplaza una conexión: rol Miembro, línea de reemplazo y línea del fondo", async () => {
    h.auth = { ...h.auth, role: "investor", is_owner: false };
    routes["GET /mcp-consent-info"] = () => ({ body: info({ org_kind: "fund", org_name: "Fondo Norte", is_owner: false, replaces_existing: true }) });
    mount();
    await settle();
    expect(screen.getByText("Entras como ana@example.com y conectas Fondo Norte, tu fondo, como Miembro.")).toBeInTheDocument();
    expect(screen.getByText("Ya tienes Claude conectado. Esta conexión lo reemplazará.")).toBeInTheDocument();
    expect(screen.getByText("Lo que tu fondo anote en la memoria se conserva aunque una startup se desconecte.")).toBeInTheDocument();
    expect(screen.getByText(/^Podrá: consultar las métricas publicadas de las startups conectadas a tu fondo/)).toBeInTheDocument();
    expect(screen.getByText(/No podrá: modificar datos de las startups ni cargar valores\./)).toBeInTheDocument();   // el fondo sí tiene prohibido cargar
  });

  it("sin correo en la sesión se omite 'Entras como'", async () => {
    h.auth = { ...h.auth, email: null };
    mount();
    await settle();
    expect(screen.getByText("Conectas Acme SA, tu startup, como Dueño.")).toBeInTheDocument();
  });

  it("el nombre del cliente y de la organización son texto: nada se interpreta como HTML", async () => {
    routes["GET /mcp-consent-info"] = () => ({ body: info({ client_name: "<img src=x onerror=alert(1)>Claude", org_name: "<b>Acme</b>" }) });
    const { container } = mount();
    await settle();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(screen.getByRole("heading", { name: "Conectar <img src=x onerror=alert(1)>Claude con CloudValley" })).toBeInTheDocument();
  });
});

describe("Permitir: decidir", () => {
  it("Permitir: un solo decide aunque haya doble clic, luego un solo complete y luego navega al destino", async () => {
    mount();
    await settle();
    const button = allowButton()!;
    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    await settle();
    expect(calls.slice(2).map((_, i) => path(i + 2))).toEqual(["POST /mcp-consent-decide", "POST /authorize/complete"]);
    const decide = calls[2];
    expect(JSON.parse(String(decide.init?.body))).toEqual({ tx: TX, decision: "allow" });
    expect(header(decide, "X-CV-Bind")).toBe(BIND);
    const complete = calls[3];
    expect(complete.init?.credentials).toBe("include");
    expect(header(complete, "Accept")).toBe("application/json");
    expect(String(complete.init?.body)).toBe(new URLSearchParams({ tx_id: TX, ticket: TICKET }).toString());
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(REDIRECT);
  });

  it("ninguna llamada lleva bind_token, ticket ni correo en la URL, y nada queda en storage", async () => {
    mount();
    await settle();
    await click(allowButton()!);
    await settle();
    for (const c of calls) {
      expect(c.url).not.toContain(BIND);
      expect(c.url).not.toContain(TICKET);
      expect(c.url).not.toContain("ana");
      expect(c.url).not.toContain("example.com");
    }
    for (const store of [localStorage, sessionStorage]) {
      const dump = JSON.stringify(Object.fromEntries(Object.entries(store)));
      expect(dump).not.toContain(BIND);
      expect(dump).not.toContain(TICKET);
      expect(dump).not.toContain(TX);
    }
  });

  it("mientras envía, el botón dice Conectando y los dos botones quedan deshabilitados", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const base = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).includes("mcp-consent-decide")) await gate;
        return base(url, init);
      }),
    );
    mount();
    await settle();
    await click(allowButton()!);
    expect(screen.getByRole("button", { name: "Conectando Claude…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "No conectar" })).toBeDisabled();
    await act(async () => release());
    await settle();
    expect(navigate).toHaveBeenCalledWith(REDIRECT);
  });

  it("No conectar: deny con tx_id, sin ticket, y navega con access_denied; no se llamó a decide", async () => {
    mount();
    await settle();
    await click(screen.getByRole("button", { name: "No conectar" }));
    await settle();
    const deny = calls.find((c) => c.path === "/authorize/deny")!;
    expect(String(deny.init?.body)).toBe(new URLSearchParams({ tx_id: TX }).toString());
    expect(calls.some((c) => c.path === "/mcp-consent-decide")).toBe(false);
    expect(navigate).toHaveBeenCalledWith("https://claude.example/callback?error=access_denied");
  });

  it("deny que falla en la red: avisa, deja reintentar y no navega", async () => {
    routes["POST /authorize/deny"] = () => "network";
    mount();
    await settle();
    await click(screen.getByRole("button", { name: "No conectar" }));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos volver a Claude. Prueba de nuevo.");
    expect(navigate).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "No conectar" })).not.toBeDisabled();
  });

  it("un destino que no es https ni un esquema registrado (javascript:, data:) no se sigue", async () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "http://claude.example/cb", "no es una url"]) {
      cleanup();
      navigate.mockClear();
      routes["POST /authorize/complete"] = () => ({ body: { redirect_to: bad } });
      mount();
      await settle();
      await click(allowButton()!);
      await settle();
      expect(navigate).not.toHaveBeenCalled();
      expect(screen.getByRole("alert")).toHaveTextContent("No pudimos terminar de conectar Claude.");
    }
  });

  it("fallo de complete: es terminal, sin reintentar complete ni decide, y solo queda Volver a Claude", async () => {
    routes["POST /authorize/complete"] = () => ({ status: 400, body: { error: "tx_not_available" } });
    mount();
    await settle();
    await click(allowButton()!);
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos terminar de conectar Claude. Vuelve a Claude y pulsa Conectar otra vez.");
    expect(allowButton()).toBeNull();
    expect(screen.getByRole("button", { name: "Volver a Claude" })).toBeInTheDocument();
    expect(calls.filter((c) => c.path === "/authorize/complete")).toHaveLength(1);
    expect(calls.filter((c) => c.path === "/mcp-consent-decide")).toHaveLength(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("decide rechaza por carrera (limit_connections, org_changed): pinta la fila y no llama a complete", async () => {
    routes["POST /mcp-consent-decide"] = () => ({ status: 403, body: { code: "limit_connections", client_name: "Claude" } });
    mount();
    await settle();
    await click(allowButton()!);
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(/Llegaste al máximo de conexiones de IA activas/);
    expect(calls.some((c) => c.path === "/authorize/complete")).toBe(false);
    cleanup();
    routes["POST /mcp-consent-decide"] = () => ({ status: 409, body: { code: "org_changed" } });
    mount();
    await settle();
    await click(allowButton()!);
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(/Tu cuenta cambió desde que abriste esta pantalla/);
  });

  it("decide 404: estado Enlace, sin segundo decide", async () => {
    routes["POST /mcp-consent-decide"] = () => ({ status: 404, body: {} });
    mount();
    await settle();
    await click(allowButton()!);
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(/venció, ya se usó o se abrió en otro navegador/);
    expect(calls.filter((c) => c.path === "/mcp-consent-decide")).toHaveLength(1);
  });

  it("decide 401 sin code: renueva la sesión y reintenta una sola vez; con éxito sigue hasta navegar", async () => {
    let n = 0;
    routes["POST /mcp-consent-decide"] = () => (++n === 1 ? { status: 401, body: {} } : { body: { ticket: TICKET } });
    mount();
    await settle();
    await click(allowButton()!);
    await settle();
    expect(h.auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(calls.filter((c) => c.path === "/mcp-consent-decide")).toHaveLength(2);
    expect(navigate).toHaveBeenCalledWith(REDIRECT);
  });

  it("decide 401 sin code que sigue en 401: Tu sesión terminó con Volver a Claude, sin más reintentos", async () => {
    routes["POST /mcp-consent-decide"] = () => ({ status: 401, body: {} });
    mount();
    await settle();
    await click(allowButton()!);
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("Tu sesión terminó. Vuelve a Claude y pulsa Conectar otra vez.");
    expect(h.auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(calls.filter((c) => c.path === "/mcp-consent-decide")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Volver a Claude" })).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("decide 401 con reauth_required: panel de reautenticación (sin renovar la sesión) y nunca Permitir", async () => {
    routes["POST /mcp-consent-decide"] = () => ({ status: 401, body: { code: "reauth_required" } });
    mount();
    await settle();
    await click(allowButton()!);
    await settle();
    expect(h.auth.refreshSession).not.toHaveBeenCalled();
    expect(screen.getByTestId("memory-reauth")).toBeInTheDocument();
    expect(allowButton()).toBeNull();
  });

  it("decide con 503 o red caída: No se pudo verificar con Probar de nuevo, sin dar nada por aprobado", async () => {
    routes["POST /mcp-consent-decide"] = () => "network";
    mount();
    await settle();
    await click(allowButton()!);
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos verificar la conexión de IA. Prueba de nuevo en unos minutos.");
    expect(calls.some((c) => c.path === "/authorize/complete")).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("Permitir: renovación de sesión durante Permitir", () => {
  const tree = () => (
    <MemoryRouter initialEntries={[`/conectar-ia/${TX}`]}>
      <Routes>
        <Route path="/conectar-ia/:txId" element={<ConnectAi />} />
      </Routes>
    </MemoryRouter>
  );
  /** Frena `decide` hasta soltar la compuerta, para poder re-renderizar con el envío en vuelo. */
  const gateDecide = () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const base = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (String(url).includes("/mcp-consent-decide")) await gate;
      return base(url, init);
    });
    return release;
  };

  it("un re-render del proveedor con refreshSession nuevo en vuelo no reabre el candado: un solo check y un solo decide", async () => {
    const fresh = () => ({ ...h.auth, refreshSession: vi.fn(async () => true) });
    h.auth = fresh();
    const { rerender } = render(tree());
    await settle();
    const release = gateDecide();
    await click(allowButton()!);
    h.auth = fresh();
    rerender(tree());
    await settle();
    h.auth = fresh();
    rerender(tree());
    release();
    await settle();
    expect(calls.filter((c) => c.path === "/authorize/check")).toHaveLength(1);
    expect(calls.filter((c) => c.path === "/mcp-consent-info")).toHaveLength(1);
    expect(calls.filter((c) => c.path === "/mcp-consent-decide")).toHaveLength(1);
    expect(calls.filter((c) => c.path === "/authorize/complete")).toHaveLength(1);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["el correo", { email: "otra@example.com" }],
    ["el rol", { role: "investor" }],
  ])("si al renovar la sesión cambia %s, no se reintenta decide: recarga la información y pide un clic nuevo", async (_n, change) => {
    let n = 0;
    routes["POST /mcp-consent-decide"] = () => (++n === 1 ? { status: 401, body: {} } : { body: { ticket: TICKET } });
    const { rerender } = render(tree());
    h.auth = { ...h.auth, refreshSession: vi.fn(async () => { h.auth = { ...h.auth, ...change }; rerender(tree()); return true; }) };
    rerender(tree());
    await settle();
    await click(allowButton()!);
    await settle();
    expect(calls.filter((c) => c.path === "/mcp-consent-decide")).toHaveLength(1);
    expect(calls.filter((c) => c.path === "/authorize/complete")).toHaveLength(0);
    expect(calls.filter((c) => c.path === "/mcp-consent-info")).toHaveLength(2);
    expect(navigate).not.toHaveBeenCalled();
    expect(allowButton()).toBeInTheDocument();
  });

  it("los caracteres de formato Unicode (Cf) del nombre del cliente no llegan al DOM", async () => {
    routes["GET /mcp-consent-info"] = () => ({ body: info({ client_name: "Cla\u200bu\u2060de\ufeff\u00ad" }) });
    mount();
    await settle();
    expect(screen.getByRole("heading", { name: "Conectar Claude con CloudValley" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/[\u200b\u2060\ufeff\u00ad]/);
  });
});

describe("Permitir: tabla de estados", () => {
  const linkText =
    /Este pedido de conexión de IA venció, ya se usó o se abrió en otro navegador\. Vuelve a la app de IA, pulsa Conectar otra vez y abre el correo en este mismo navegador\./;

  it("Enlace por check no ok (incluido tx_other_browser): no llama a consent-info ni a deny y solo ofrece Ir a CloudValley", async () => {
    routes["GET /authorize/check"] = () => ({ body: { result: "tx_other_browser" } });
    mount();
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(linkText);
    expect(calls.map((c) => c.path)).toEqual(["/authorize/check"]);
    expect(screen.getByRole("link", { name: "Ir a CloudValley" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("button", { name: /Volver a/ })).toBeNull();
    expect(allowButton()).toBeNull();
  });

  it("Enlace por 404 de consent-info", async () => {
    routes["GET /mcp-consent-info"] = () => ({ status: 404, body: {} });
    mount();
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(linkText);
    expect(screen.queryByRole("button", { name: /Volver a/ })).toBeNull();
  });

  it("un tx_id que no son 32 hex es Enlace sin hacer ninguna llamada", async () => {
    mount("/conectar-ia/no-es-un-id");
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(linkText);
    expect(calls).toHaveLength(0);
  });

  it.each([
    ["503 en check", () => (routes["GET /authorize/check"] = () => ({ status: 503, body: { result: "unavailable" } }))],
    ["429 en check", () => (routes["GET /authorize/check"] = () => ({ status: 429, body: { result: "rate_limited" } }))],
    ["red caída en check", () => (routes["GET /authorize/check"] = () => "network")],
    ["500 en consent-info", () => (routes["GET /mcp-consent-info"] = () => ({ status: 500, body: {} }))],
    ["429 en consent-info", () => (routes["GET /mcp-consent-info"] = () => ({ status: 429, body: {} }))],
    ["check_failed", () => (routes["GET /mcp-consent-info"] = () => ({ status: 503, body: { code: "check_failed" } }))],
  ])("No se pudo verificar: %s", async (_name, setup) => {
    setup();
    mount();
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos verificar la conexión de IA. Prueba de nuevo en unos minutos.");
    expect(screen.getByRole("button", { name: "Probar de nuevo" })).toBeInTheDocument();
    expect(actionLabels().some((l) => l?.startsWith("Volver a "))).toBe(true);
    expect(allowButton()).toBeNull();
  });

  it("Probar de nuevo repite check desde cero y no reutiliza un bind_token guardado", async () => {
    let n = 0;
    routes["GET /authorize/check"] = () => (++n === 1 ? { status: 503, body: {} } : { body: { result: "ok", bind_token: "otro-bind" } });
    mount();
    await settle();
    await click(screen.getByRole("button", { name: "Probar de nuevo" }));
    await settle();
    expect(calls.filter((c) => c.path === "/authorize/check")).toHaveLength(2);
    expect(header(calls.filter((c) => c.path === "/mcp-consent-info")[0], "X-CV-Bind")).toBe("otro-bind");
    expect(allowButton()).toBeInTheDocument();
  });

  const reject = (code: string, status = 403) => {
    routes["GET /mcp-consent-info"] = () => ({ status, body: { code, client_name: "Claude" } });
  };

  it.each([
    ["role_not_allowed", "user", /Tu cuenta todavía no está en una startup ni en un fondo\. Cuando te acepten, podrás conectar Claude\./, ["Ver mis invitaciones", "Volver a Claude"]],
    ["role_not_allowed", "admin", /Las cuentas de administrador no conectan Claude\./, ["Volver a Claude", "Ir a CloudValley"]],
    ["member_not_allowed", "user", /Por ahora solo el dueño de tu startup puede conectar Claude\./, ["Volver a Claude"]],
    ["org_changed", "user", /Tu cuenta cambió desde que abriste esta pantalla\. Vuelve a Claude y empieza otra vez\./, ["Volver a Claude"]],
    ["org_not_enabled", "user", /Tu startup todavía no tiene esta función activada\. Escríbenos a team@cloudvalley\.vc\./, ["Volver a Claude"]],
    ["account_not_ok", "investor", /Tu fondo todavía no tiene esta función activada/, ["Volver a Claude"]],
    ["mcp_disabled", "user", /Conectar Claude no está disponible por ahora\. Inténtalo más tarde\./, ["Volver a Claude"]],
    ["config_invalid", "user", /Conectar Claude no está disponible por ahora/, ["Volver a Claude"]],
    ["client_unavailable", "user", /No se puede continuar con esta conexión de IA\. Vuelve a Claude y pulsa Conectar otra vez\./, ["Volver a Claude"]],
    ["id_not_supported", "user", /No se puede continuar con esta conexión de IA/, ["Volver a Claude"]],
    ["plan_no_ai", "user", /Tu plan actual no incluye usar CloudValley desde Claude\. Mira qué incluye cada plan en Tu plan\./, ["Ir a Tu plan", "Volver a Claude"]],
  ])("rechazo %s (rol %s): texto, sin Permitir y con su salida", async (code, role, text, labels) => {
    h.auth = { ...h.auth, role };
    reject(code);
    mount();
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(allowButton()).toBeNull();
    for (const label of labels) expect(actionLabels()).toContain(label);
  });

  it("plan sin IA para un miembro: no ofrece Ir a Tu plan y manda al dueño", async () => {
    h.auth = { ...h.auth, is_owner: false };
    reject("plan_no_ai");
    mount();
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("Pídele al dueño de tu startup que lo revise en Tu plan.");
    expect(screen.queryByRole("link", { name: "Ir a Tu plan" })).toBeNull();
  });

  it("límite por marca del 200: sin Permitir, Ir a Configuración apunta a Conexiones de IA; texto distinto para dueño y miembro", async () => {
    routes["GET /mcp-consent-info"] = () => ({ body: info({ limit_connections: true, reauth_required: true }) });
    mount();
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(/Si no, escríbenos a team@cloudvalley\.vc\./);
    expect(screen.getByRole("link", { name: "Ir a Configuración" })).toHaveAttribute("href", "/settings/conexiones-ia");
    expect(screen.queryByTestId("memory-reauth")).toBeNull();
    expect(allowButton()).toBeNull();
    cleanup();
    h.auth = { ...h.auth, is_owner: false, role: "investor" };
    mount();
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("Si no, pídele a el dueño de tu fondo que revise las conexiones de IA.");
  });

  it("código desconocido: se trata como Otros rechazos, con Volver, sin pintar el código y registrándolo sin tx_id", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    reject("codigo_nuevo_del_backend");
    mount();
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("No se puede continuar con esta conexión de IA.");
    expect(document.body.textContent).not.toContain("codigo_nuevo_del_backend");
    expect(screen.getByRole("button", { name: "Volver a Claude" })).toBeInTheDocument();
    expect(warn).toHaveBeenCalledWith("mcp_consent_unknown_code", "codigo_nuevo_del_backend");
    expect(JSON.stringify(warn.mock.calls)).not.toContain(TX);
  });

  it("un rechazo sin client_name usa un nombre genérico en los botones", async () => {
    routes["GET /mcp-consent-info"] = () => ({ status: 403, body: { code: "member_not_allowed" } });
    mount();
    await settle();
    expect(screen.getByRole("button", { name: "Volver a tu app de IA" })).toBeInTheDocument();
  });

  it("todo estado de rechazo con Volver llama a deny y navega", async () => {
    reject("org_changed");
    mount();
    await settle();
    await click(screen.getByRole("button", { name: "Volver a Claude" }));
    await settle();
    expect(calls.some((c) => c.path === "/authorize/deny")).toBe(true);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it("deny que responde 400 (transacción ya no válida): pasa al estado Enlace", async () => {
    reject("org_changed");
    routes["POST /authorize/deny"] = () => ({ status: 400, body: { error: "tx_not_available" } });
    mount();
    await settle();
    await click(screen.getByRole("button", { name: "Volver a Claude" }));
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(linkText);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("consent-info 401 sin code: renueva la sesión una vez y reintenta; si sigue, Tu sesión terminó", async () => {
    routes["GET /mcp-consent-info"] = () => ({ status: 401, body: {} });
    mount();
    await settle();
    expect(h.auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(calls.filter((c) => c.path === "/mcp-consent-info")).toHaveLength(2);
    expect(screen.getByRole("alert")).toHaveTextContent("Tu sesión terminó.");
  });

  it("sin la variable del servicio de acceso: estado de error genérico, sin llamadas y sin Permitir", async () => {
    vi.stubEnv("VITE_MCP_ACCESS_ORIGIN", "");
    mount();
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("Conectar una app de IA no está disponible por ahora. Inténtalo más tarde.");
    expect(calls).toHaveLength(0);
    expect(allowButton()).toBeNull();
  });

  it("un origen con esquema no https (javascript:, http remoto) se descarta como si faltara", async () => {
    for (const bad of ["javascript:alert(1)", "http://mcp.test", "mcp.test"]) {
      cleanup();
      vi.stubEnv("VITE_MCP_ACCESS_ORIGIN", bad);
      mount();
      await settle();
      expect(calls).toHaveLength(0);
    }
  });
});

describe("Permitir: reautenticación", () => {
  const needsReauth = () => {
    routes["GET /mcp-consent-info"] = () => ({ body: info({ reauth_required: true }) });
  };

  it("reauth_required: muestra el panel con el correo de la sesión, nunca Permitir, y no navega a Login", async () => {
    needsReauth();
    mount();
    await settle();
    const panel = screen.getByTestId("memory-reauth");
    expect(panel).toHaveTextContent("Para conectar Claude, confirma que eres tú. Te enviaremos un enlace a ana@example.com. Ábrelo en este mismo navegador.");
    expect(within(panel).getByRole("button", { name: "Enviarme el enlace" })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Volver a Claude" })).toBeInTheDocument();
    expect(allowButton()).toBeNull();
    expect(screen.queryByTestId("login")).toBeNull();
  });

  it("Enviarme el enlace: request-magic-link con el correo de la sesión y next=/conectar-ia/<tx>; luego el aviso de seguir en la pestaña nueva", async () => {
    needsReauth();
    routes["POST /request-magic-link"] = () => ({ body: {} });
    mount();
    await settle();
    await click(screen.getByRole("button", { name: "Enviarme el enlace" }));
    await settle();
    const sent = calls.find((c) => c.method === "POST" && c.path === "/request-magic-link")!;
    expect(JSON.parse(String(sent.init?.body))).toEqual({ email: "ana@example.com", next: `/conectar-ia/${TX}` });
    expect(sent.url).not.toContain("ana");
    expect(screen.getByText("Revisa tu correo y abre el enlace. Seguirás en una pestaña nueva y puedes cerrar esta.")).toBeInTheDocument();
    expect(h.auth.signOut).not.toHaveBeenCalled();
    expect(allowButton()).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("sin correo en la sesión: el panel no envía, muestra el texto y solo ofrece Volver a Claude (deny)", async () => {
    needsReauth();
    h.auth = { ...h.auth, email: null };
    mount();
    await settle();
    expect(screen.getByTestId("memory-reauth")).toHaveTextContent("No pudimos enviar el enlace. Vuelve a Claude y pulsa Conectar otra vez.");
    expect(screen.queryByRole("button", { name: "Enviarme el enlace" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Entrar de nuevo" })).toBeNull();
    await click(screen.getByRole("button", { name: "Volver a Claude" }));
    await settle();
    expect(calls.some((c) => c.path === "/authorize/deny")).toBe(true);
    expect(calls.some((c) => c.path === "/request-magic-link" && c.method === "POST")).toBe(false);
  });

  it("una sesión vieja con un rechazo recibe el rechazo, sin pasar por el correo", async () => {
    routes["GET /mcp-consent-info"] = () => ({ status: 403, body: { code: "member_not_allowed", client_name: "Claude" } });
    mount();
    await settle();
    expect(screen.queryByTestId("memory-reauth")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(/solo el dueño/);
  });
});

describe("Permitir: rutas, analítica y tono", () => {
  it("/conectar-ia/* pasa pathAllowedForRole para los tres roles", async () => {
    const { pathAllowedForRole } = await import("@/lib/navigation");
    for (const role of ["user", "investor", "admin"] as const) expect(pathAllowedForRole(`/conectar-ia/${TX}`, role)).toBe(true);
  });

  it("la analítica recibe la plantilla de la ruta, sin el tx_id", async () => {
    const { templatePath } = await import("@/lib/navigation");
    expect(templatePath(`/conectar-ia/${TX}`)).toBe("/conectar-ia/:tx");
  });

  it("los textos de la pantalla cumplen el tono: sin guiones largos, exclamaciones, emojis ni voseo", async () => {
    const { mcpConsentText } = await import("@/lib/mcpConsentText");
    const out: string[] = [];
    for (const v of Object.values(mcpConsentText)) {
      if (typeof v === "string") out.push(v);
      else out.push((v as (...a: unknown[]) => string)("Claude", "startup", "Acme", true, 3, null));
    }
    const all = out.join("\n");
    expect(all).not.toMatch(/[—–!¡]|\p{Extended_Pictographic}/u);
    expect(all).not.toMatch(/\b(podés|tenés|cargá|vos|sos|usted)\b/i);
  });
});
