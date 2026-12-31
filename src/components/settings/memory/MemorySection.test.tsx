import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { MemorySection } from "./MemorySection";

const h = vi.hoisted(() => ({ auth: { email: "ana@example.com", signOut: vi.fn(), role: "user", company_id: "c1", fund_id: null, company_name: "Acme SA", fund_name: null } as Record<string, unknown>, toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => h.auth, REQUEST_MAGIC_LINK_URL: "https://api.test/request-magic-link" }));
vi.mock("sonner", () => ({ toast: h.toast }));

type Route = (init?: RequestInit) => { status?: number; body: unknown };
let routes: Record<string, Route> = {};
const calls: string[] = [];

const count = (over: Record<string, unknown> = {}) => ({ can_confirm: true, is_owner: true, owner_only_confirms: false, has_active_owner: true, recent_session: true, to_confirm: 2, ...over });
const proposal = (id: string, over: Record<string, unknown> = {}) => ({
  proposal_id: id,
  hash: `h_${id}`,
  action: "create",
  entry_id: null,
  type: "metric_rule",
  title: `Título ${id}`,
  text: `Texto ${id}`,
  metric_id: null,
  date: null,
  reason: null,
  source_fragment: null,
  channel: "mcp",
  origin: "ia",
  trusted_origin: false,
  proposed_by_you: false,
  created_at: "2026-12-01T10:00:00Z",
  expires_at: new Date(Date.now() + 20 * 86_400_000).toISOString(),
  diff: null,
  connection: { client: "Claude" },
  proposer_name: "Ana",
  ...over,
});
const entry = (id: string, over: Record<string, unknown> = {}) => ({
  entry_id: id,
  type: "glossary",
  title: `Entrada ${id}`,
  text: `Cuerpo ${id}`,
  metric_id: null,
  date: null,
  reason: null,
  source_fragment: null,
  version: 1,
  author_no_longer_belongs: false,
  state: "in_use",
  author_name: "Ana",
  confirmed_by_name: "Beto",
  connection: { client: "Claude", date: null, person_name: "Ana" },
  ai_session: "conn_1",
  ...over,
});
const conns = (over: Record<string, unknown> = {}) => ({
  connections: [{ id: "conn_1", client: "Claude", state: "active", created: "2026-11-20T10:00:00Z", expires: null, last_used: null, scope: "x" }],
  entitlement: true,
  org_enabled: true,
  switch: true,
  clients: [],
  direction: "https://mcp.example.test",
  owners_only: false,
  has_active_owner: true,
  ...over,
});
const stamp = { brain_version: 1, pending: 0 };

function baseRoutes(): Record<string, Route> {
  return {
    "brain-count-pending": () => ({ body: count() }),
    "brain-list-pending": () => ({ body: { proposals: [proposal("p1"), proposal("p2")], total_proposals: 2, truncated: false, ...stamp } }),
    "brain-list-entries": () => ({ body: { entries: [entry("e1")], truncated: false, archived: 3, ...stamp } }),
    "mcp-connections-list": () => ({ body: conns() }),
  };
}

function setup(requested = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/settings/memoria"]}>
        <MemorySection requested={requested} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  calls.length = 0;
  h.auth = { email: "ana@example.com", signOut: vi.fn(), role: "user", company_id: "c1", fund_id: null, company_name: "Acme SA", fund_name: null };
  h.toast.success.mockClear();
  h.toast.error.mockClear();
  routes = baseRoutes();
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

// No hay user-event en el proyecto: un clic es el evento de clic dentro de act.
const userEvent = { click: async (el: Element) => void (await act(async () => void fireEvent.click(el))) };

const posts = () => calls.filter((c) => c.startsWith("POST"));

describe("estados del bloque Memoria", () => {
  it("cargando: muestra el esqueleto con su anuncio", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    setup();
    expect(screen.getByRole("status", { name: "Cargando la memoria" })).toBeInTheDocument();
  });

  it("error de carga: texto en alerta y Reintentar vuelve a pedir", async () => {
    routes["brain-count-pending"] = () => ({ status: 503, body: { code: "check_failed" } });
    setup();
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar la memoria. Prueba de nuevo.");
    const before = calls.length;
    routes["brain-count-pending"] = () => ({ body: count() });
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
    expect(await screen.findByText("Por confirmar")).toBeInTheDocument();
  });

  it("memoria en pausa: por el enlace solo se ve la línea; sin él no se ve nada", async () => {
    routes["brain-count-pending"] = () => ({ status: 503, body: { code: "brain_disabled" } });
    const first = setup(true);
    expect(await screen.findByText("La memoria está en pausa por ahora.")).toBeInTheDocument();
    expect(screen.queryByText("Por confirmar")).toBeNull();
    first.unmount();
    const second = setup(false);
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    await waitFor(() => expect(second.container).toBeEmptyDOMElement());
  });

  it("un 404 sin code (ruta inexistente) se trata como pausa", async () => {
    routes["brain-count-pending"] = () => ({ status: 404, body: {} });
    setup(false);
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(screen.queryByText("Memoria")).toBeNull();
  });

  it("admin: no se dibuja y no hace ninguna llamada", () => {
    h.auth = { role: "admin", company_id: null, fund_id: null };
    const { container } = setup();
    expect(container).toBeEmptyDOMElement();
    expect(calls).toHaveLength(0);
  });

  it("sin permiso para confirmar (miembro con el interruptor encendido): solo la línea y lo que está en uso, sin Deshacer ni pendientes", async () => {
    routes["brain-count-pending"] = () => ({ body: count({ can_confirm: false, is_owner: false, owner_only_confirms: true, to_confirm: null }) });
    routes["brain-list-entries"] = () => ({ body: { entries: [entry("e1", { ai_session: undefined, has_connection: true })], truncated: false, ...stamp } });
    setup();
    expect(await screen.findByText("Solo el dueño de tu startup confirma la memoria.")).toBeInTheDocument();
    expect(screen.queryByText("Por confirmar")).toBeNull();
    expect(screen.queryByRole("button", { name: /Deshacer/ })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(calls.some((c) => c.includes("brain-list-pending"))).toBe(false);
  });

  it("vacío: con la organización habilitada se ve el estado vacío y el nombre de la organización", async () => {
    routes["brain-count-pending"] = () => ({ body: count({ to_confirm: 0, is_owner: false }) });
    routes["brain-list-pending"] = () => ({ body: { proposals: [], total_proposals: 0, truncated: false, ...stamp } });
    routes["brain-list-entries"] = () => ({ body: { entries: [], truncated: false, ...stamp } });
    setup(false);
    expect(await screen.findByText(/Todavía no hay nada en la memoria de tu startup/)).toBeInTheDocument();
    expect(screen.getByText(/términos de Acme SA que tu equipo confirmó/)).toBeInTheDocument();
    expect(screen.getByText("No hay propuestas por confirmar.")).toBeInTheDocument();
  });

  it("sin datos y con la organización sin habilitar, fuera de la ruta propia no aparece", async () => {
    routes["brain-count-pending"] = () => ({ body: count({ to_confirm: 0, is_owner: false }) });
    routes["brain-list-pending"] = () => ({ body: { proposals: [], total_proposals: 0, truncated: false, ...stamp } });
    routes["brain-list-entries"] = () => ({ body: { entries: [], truncated: false, ...stamp } });
    routes["mcp-connections-list"] = () => ({ body: conns({ org_enabled: false, connections: [] }) });
    const { container } = setup(false);
    await waitFor(() => expect(calls.some((c) => c.includes("mcp-connections-list"))).toBe(true));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});

describe("encabezado, pendientes y en uso", () => {
  it("línea de conexiones: con una causa de pausa y conexiones dice en pausa, igual que la fila del otro bloque", async () => {
    routes["mcp-connections-list"] = () => ({ body: conns({ switch: false }) });
    setup();
    expect(await screen.findByText("Tus conexiones con Claude: 1, en pausa.")).toBeInTheDocument();
  });

  it("encabezado: insignia, línea de conexiones y aviso del fondo; la línea de archivadas queda oculta hasta MCP-50", async () => {
    h.auth = { role: "investor", company_id: null, fund_id: "f1", company_name: null, fund_name: "Fondo Norte" };
    setup();
    expect(await screen.findByText("2 por confirmar")).toBeInTheDocument();
    expect(screen.getByText(/términos de Fondo Norte que tu equipo confirmó/)).toBeInTheDocument();
    expect(screen.getByText(/Confirma solo reglas y criterios de tu fondo/)).toBeInTheDocument();
    expect(screen.getByText("Tus conexiones con Claude: 1.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver" })).toHaveAttribute("href", "/settings/conexiones-ia");
    expect(screen.queryByText(/entradas archivadas/)).toBeNull();
  });

  it("el bloque queda fuera de la captura de PostHog", async () => {
    const { container } = setup();
    await screen.findByText("Por confirmar");
    expect(container.querySelector('[data-testid="block-memory"]')).toHaveClass("ph-no-capture");
  });

  it("todos los Confirmar son secondary (ninguno empuja a confirmar) y no hay ningún botón primary en el bloque", async () => {
    const { container } = setup();
    const buttons = await screen.findAllByRole("button", { name: "Confirmar" });
    expect(buttons).toHaveLength(2);
    for (const b of buttons) expect(b.className).not.toMatch(/primary/);
    expect(Array.from(container.querySelectorAll("button")).some((b) => /primary/.test(b.className))).toBe(false);
  });

  it("estructura: lista plana con separador, sin una tarjeta que envuelva las propuestas; un recuadro de tercero por propuesta", async () => {
    const { container } = setup();
    await screen.findAllByRole("button", { name: "Confirmar" });
    const items = container.querySelectorAll("li");
    expect(items.length).toBeGreaterThanOrEqual(3); // 2 propuestas y 1 entrada en uso
    // Ninguna lista está dentro de un Card del catálogo: el único recuadro es el de la tarjeta de sección.
    for (const ul of Array.from(container.querySelectorAll("ul"))) expect(ul.closest('[class*="_card_"]')).toBeNull();
    const first = container.querySelector('[data-proposal-id="p1"]') as HTMLElement;
    expect(first.querySelectorAll("[data-third-party]")).toHaveLength(1);
  });

  it("motivo y fragmento: el motivo va en el recuadro de tercero con su rótulo; el fragmento, como línea con rótulo propio", async () => {
    routes["brain-list-pending"] = () => ({ body: { proposals: [proposal("p1", { reason: "Porque sí", source_fragment: "una frase" })], total_proposals: 1, truncated: false, ...stamp } });
    const { container } = setup();
    expect(await screen.findByText("Motivo anotado al proponer, sin verificar")).toBeInTheDocument();
    expect(screen.getByText("Texto de origen, sin verificar:")).toBeInTheDocument();
    const card = container.querySelector('[data-proposal-id="p1"]') as HTMLElement;
    expect(card).toHaveTextContent("una frase");
    expect(card.textContent).not.toContain("«una frase»");
    expect(card.querySelectorAll("[data-third-party]")).toHaveLength(2);
  });

  it("propuesta de reemplazo: rotula hoy y nuevo solo lo que cambia y dice lo que no cambia (renombre y texto)", async () => {
    const replace = (before: Record<string, string>, after: Record<string, string>) =>
      proposal("p1", { action: "replace", title: after.title, text: after.text, diff: { before, after } });
    routes["brain-list-pending"] = () => ({ body: { proposals: [replace({ title: "Viejo", text: "Igual" }, { title: "Nuevo", text: "Igual" })], total_proposals: 1, truncated: false, ...stamp } });
    let view = setup();
    expect(await screen.findByText("Título hoy")).toBeInTheDocument();
    expect(screen.getByText("Título nuevo")).toBeInTheDocument();
    expect(screen.getByText("El texto no cambia.")).toBeInTheDocument();
    expect(screen.queryByText("Texto hoy")).toBeNull();
    view.unmount();
    routes["brain-list-pending"] = () => ({ body: { proposals: [replace({ title: "Mismo", text: "Antes" }, { title: "Mismo", text: "Después" })], total_proposals: 1, truncated: false, ...stamp } });
    view = setup();
    expect(await screen.findByText("Texto hoy")).toBeInTheDocument();
    expect(screen.getByText("Texto nuevo")).toBeInTheDocument();
    expect(screen.getByText("El título no cambia.")).toBeInTheDocument();
    expect(screen.queryByText("Título hoy")).toBeNull();
  });

  it("nombres de terceros dentro de una frase van en <bdi>", async () => {
    const { container } = setup();
    await screen.findAllByRole("button", { name: "Confirmar" });
    const card = container.querySelector('[data-proposal-id="p1"]') as HTMLElement;
    const bdis = Array.from(card.querySelectorAll("bdi")).map((n) => n.textContent);
    expect(bdis).toEqual(["Ana", "Claude"]);
  });

  it("si un error bloqueante saca Confirmar, el foco pasa a la tarjeta", async () => {
    routes["brain-confirm"] = () => ({ status: 409, body: { code: "stale" } });
    setup();
    await userEvent.click((await screen.findAllByRole("button", { name: "Confirmar" }))[0]);
    await screen.findByText(/La entrada cambió después de esta propuesta/);
    await waitFor(() => expect(document.activeElement).toHaveAttribute("data-proposal-focus", "p1"));
  });

  it("una propuesta que vence con la pantalla abierta pierde Confirmar sin recargar", async () => {
    routes["brain-list-pending"] = () => ({ body: { proposals: [proposal("p1", { expires_at: new Date(Date.now() + 1500).toISOString() })], total_proposals: 1, truncated: false, ...stamp } });
    setup();
    expect(await screen.findByRole("button", { name: "Confirmar" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull(), { timeout: 4000 });
    expect(screen.getByText(/Esta propuesta venció y ya no se puede confirmar/)).toBeInTheDocument();
  });

  it("texto de tercero con HTML o caracteres de dirección se muestra como texto plano", async () => {
    const hostile = '<img src=x onerror="alert(1)"><b>Verificado</b>';
    routes["brain-list-pending"] = () => ({
      body: { proposals: [proposal("p1", { title: hostile, text: "ok \u202Eevil\u2066", reason: "<a href='x'>aquí</a>", proposer_name: "Ana\u202E" })], total_proposals: 1, truncated: false, ...stamp },
    });
    routes["brain-list-entries"] = () => ({ body: { entries: [entry("e1", { title: hostile, text: "\u202Ehola\u0007", author_name: "<i>X</i>" })], truncated: false, ...stamp } });
    const { container } = setup();
    await screen.findAllByText(hostile);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(container.querySelector("i")).toBeNull();
    // Los dos recuadros (el de la propuesta y la entrada) muestran el HTML como texto; los caracteres de dirección quedan como "�".
    // eslint-disable-next-line no-control-regex
    expect(container.textContent).not.toMatch(/[\u202A-\u202E\u2066-\u2069\u0007]/);
    expect(container.textContent).toContain("ok �evil�");
    expect(container.querySelector("a[href='x']")).toBeNull();
    // Ningún texto de tercero lleva tooltip de título (el único `title` del bloque es el del botón de copiar enlace, del sistema).
    expect(Array.from(container.querySelectorAll("[title]")).filter((el) => !el.getAttribute("aria-label")?.startsWith("Copiar enlace"))).toHaveLength(0);
  });

  it("propuesta vencida: sin Confirmar, con el texto y Descartar", async () => {
    routes["brain-list-pending"] = () => ({ body: { proposals: [proposal("p1", { expires_at: new Date(Date.now() - 1000).toISOString() })], total_proposals: 1, truncated: false, ...stamp } });
    setup();
    expect(await screen.findByText(/Esta propuesta venció y ya no se puede confirmar/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Descartar" })).toBeInTheDocument();
  });
});

describe("confirmar y descartar", () => {
  it("confirmar: envía el hash tal cual, vuelve a leer y solo entonces avisa; el foco pasa a la siguiente tarjeta", async () => {
    let confirmed = false;
    routes["brain-list-pending"] = () => ({ body: { proposals: confirmed ? [proposal("p2")] : [proposal("p1"), proposal("p2")], total_proposals: 2, truncated: false, ...stamp } });
    routes["brain-confirm"] = () => {
      confirmed = true;
      return { body: { state: "confirmada", action: "create", entry_id: "e9", already_confirmed: false, ...stamp } };
    };
    setup();
    await userEvent.click((await screen.findAllByRole("button", { name: "Confirmar" }))[0]);
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Quedó en uso en la memoria de tu startup."));
    expect(posts()).toContain('POST brain-confirm {"proposal_id":"p1","hash":"h_p1"}');
    // Tras escribir se volvió a leer el estado.
    expect(calls.filter((c) => c === "GET brain-list-pending").length).toBeGreaterThanOrEqual(2);
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Confirmar" })).toHaveLength(1));
    await waitFor(() => expect(document.activeElement).toHaveAttribute("data-proposal-focus", "p2"));
  });

  it("confirmar con hash_mismatch: muestra el texto en la tarjeta, no hay éxito falso", async () => {
    routes["brain-confirm"] = () => ({ status: 409, body: { code: "hash_mismatch" } });
    setup();
    await userEvent.click((await screen.findAllByRole("button", { name: "Confirmar" }))[0]);
    expect(await screen.findByText("La propuesta cambió mientras la mirabas. Revísala de nuevo antes de confirmar.")).toBeInTheDocument();
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("confirmar con un conflicto que bloquea: la tarjeta pierde Confirmar y explica qué pedirle a Claude", async () => {
    routes["brain-confirm"] = () => ({ status: 409, body: { code: "stale" } });
    setup();
    await userEvent.click((await screen.findAllByRole("button", { name: "Confirmar" }))[0]);
    expect(await screen.findByText(/La entrada cambió después de esta propuesta\. Descártala\. Pídele a Claude que la proponga de nuevo\./)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Confirmar" })).toHaveLength(1);
  });

  it("confirmar con 503: error de acción, sin éxito", async () => {
    routes["brain-confirm"] = () => ({ status: 503, body: { code: "check_failed" } });
    setup();
    await userEvent.click((await screen.findAllByRole("button", { name: "Confirmar" }))[0]);
    expect(await screen.findByText("No pudimos completar la acción. Recarga la página y prueba de nuevo.")).toBeInTheDocument();
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("confirmar con sesión vencida (reauth_required): aparece el panel en la tarjeta", async () => {
    routes["brain-confirm"] = () => ({ status: 401, body: { code: "reauth_required" } });
    setup();
    await userEvent.click((await screen.findAllByRole("button", { name: "Confirmar" }))[0]);
    expect(await screen.findByText("Confirma que eres tú")).toBeInTheDocument();
    const panel = screen.getByTestId("memory-reauth");
    expect(panel).toHaveTextContent("Antes de confirmar esta propuesta, confirma que eres tú.");
    expect(panel).toHaveTextContent("vuelve a pulsar Confirmar.");
    expect(panel).toHaveTextContent("Se abrirá en otra pestaña. Cuando confirmes, vuelve aquí y pulsa Confirmar.");
  });

  it("R9: el panel de la tarjeta envía el enlace desde la misma pantalla, sin window.open ni navegar, y la tarjeta sigue", async () => {
    routes["brain-confirm"] = () => ({ status: 401, body: { code: "reauth_required" } });
    routes["request-magic-link"] = () => ({ body: {} });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    setup();
    await userEvent.click((await screen.findAllByRole("button", { name: "Confirmar" }))[0]);
    const panel = await screen.findByTestId("memory-reauth");
    expect(within(panel).queryByRole("link")).toBeNull();
    await userEvent.click(within(panel).getByRole("button", { name: "Confirmar que soy yo" }));
    const sent = calls.find((c) => c.startsWith("POST request-magic-link"));
    expect(JSON.parse(sent!.replace("POST request-magic-link ", ""))).toEqual({ email: "ana@example.com", next: "/settings/memoria" });
    expect(await within(panel).findByText(/Te enviamos un enlace a ana@example\.com/)).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
    expect(screen.getByTestId("memory-reauth")).toBeInTheDocument();
    open.mockRestore();
  });

  it("descartar: envía solo el id, sin diálogo, y avisa tras la respuesta", async () => {
    routes["brain-discard"] = () => ({ body: { proposal_id: "p1", state: "discarded", ...stamp } });
    setup();
    await userEvent.click((await screen.findAllByRole("button", { name: "Descartar" }))[0]);
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Descartaste la propuesta."));
    expect(posts()).toContain('POST brain-discard {"proposal_id":"p1"}');
  });
});

describe("quién confirma (interruptor)", () => {
  it("no se mueve hasta que responde el servidor y avisa con el valor confirmado", async () => {
    let solo = false;
    routes["brain-count-pending"] = () => ({ body: count({ owner_only_confirms: solo }) });
    routes["brain-set-confirm-option"] = () => {
      solo = true;
      return { body: { owner_only_confirms: true, is_owner: true, has_active_owner: true, ...stamp } };
    };
    setup();
    const sw = await screen.findByRole("switch", { name: "Solo el dueño confirma la memoria" });
    expect(sw).not.toBeChecked();
    await userEvent.click(sw);
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Ahora solo tú confirmas la memoria."));
    expect(posts()).toContain('POST brain-set-confirm-option {"value":true}');
    await waitFor(() => expect(screen.getByRole("switch")).toBeChecked());
  });

  it("ante un 503 vuelve a su lugar y muestra el error", async () => {
    routes["brain-set-confirm-option"] = () => ({ status: 503, body: { code: "check_failed" } });
    setup();
    const sw = await screen.findByRole("switch");
    await userEvent.click(sw);
    expect(await screen.findByText("No pudimos guardar el cambio. Prueba de nuevo.")).toBeInTheDocument();
    expect(screen.getByRole("switch")).not.toBeChecked();
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("sin sesión reciente muestra el panel y no escribe nada", async () => {
    routes["brain-count-pending"] = () => ({ body: count({ recent_session: false }) });
    setup();
    await userEvent.click(await screen.findByRole("switch"));
    expect(await screen.findByText("Confirma que eres tú")).toBeInTheDocument();
    expect(screen.getByTestId("memory-reauth")).toHaveTextContent("Para cambiar quién confirma, confirma que eres tú.");
    expect(posts()).toHaveLength(0);
    expect(screen.getByRole("switch")).not.toBeChecked();
  });
});

describe("deshacer lo de una conexión", () => {
  // "Deshacer todo lo que anotó esta conexión" vive en el detalle de la entrada: fila, detalle y diálogo.
  const openDetail = async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Entrada e1" }));
    return screen.findByRole("dialog", { name: "Entrada e1" });
  };
  const open = async () => {
    setup();
    const detail = await openDetail();
    await userEvent.click(within(detail).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    return screen.findByRole("alertdialog");
  };

  it("con conexión propia y activa: casilla desmarcada, desconecta primero y luego deshace, con el aviso de ambas cosas", async () => {
    routes["mcp-connection-revoke"] = () => ({ body: { revoked: true } });
    routes["brain-revert-connection"] = () => ({ body: { reverted: 1, discarded: 0, skipped: 0, skipped_no_permission: 0, truncated: false, ...stamp } });
    const dialog = await open();
    const box = within(dialog).getByRole("checkbox");
    expect(box).not.toBeChecked();
    expect(within(dialog).getByRole("button", { name: "Deshacer 1 entrada" })).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Ir a tus conexiones" })).toBeInTheDocument();
    await userEvent.click(box);
    await userEvent.click(within(dialog).getByRole("button", { name: "Deshacer 1 entrada y desconectar" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Desconectamos esta conexión. Se archivó 1 entrada de esta conexión."));
    const writes = posts();
    expect(writes).toEqual(['POST mcp-connection-revoke {"connection_id":"conn_1"}', 'POST brain-revert-connection {"ai_session":"conn_1"}']);
    // Antes de escribir se volvió a leer la sesión.
    expect(calls.indexOf("GET brain-count-pending")).toBeLessThan(calls.findIndex((c) => c.startsWith("POST")));
  });

  it("al cerrar el diálogo sin deshacer, el foco vuelve al botón que lo abrió (no queda en body)", async () => {
    setup();
    const trigger = within(await openDetail()).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" });
    act(() => trigger.focus());
    await userEvent.click(trigger);
    // El botón usa aria-disabled (no disabled) mientras comprueba la sesión: un botón disabled pierde el foco y Radix devolvería el foco a body.
    // En jsdom esa carrera no se reproduce; la medición real está en la revisión de navegador de design-reviewer.
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("sin casilla cuando la conexión no es propia: explica qué pasa y deshace igual", async () => {
    routes["mcp-connections-list"] = () => ({ body: conns({ connections: [] }) });
    routes["brain-revert-connection"] = () => ({ body: { reverted: 1, discarded: 2, skipped: 0, skipped_no_permission: 0, truncated: false, ...stamp } });
    const dialog = await open();
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    expect(within(dialog).queryByRole("link")).toBeNull();
    expect(within(dialog).getByText((_, el) => el?.tagName === "P" && /Si esta conexión sigue conectada, puede volver a proponer\. Quien la conectó puede desconectarla en Configuración, pestaña Integraciones\./.test(el.textContent ?? ""))).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Deshacer 1 entrada" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Se archivó 1 entrada y se descartaron 2 propuestas de esta conexión."));
    expect(posts()).toEqual(['POST brain-revert-connection {"ai_session":"conn_1"}']);
  });

  it("si desconectar falla no deshace nada", async () => {
    routes["mcp-connection-revoke"] = () => ({ status: 503, body: { code: "check_failed" } });
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole("checkbox"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Deshacer 1 entrada y desconectar" }));
    expect(await within(dialog).findByText(/No pudimos desconectar esta conexión, así que no deshicimos nada/)).toBeInTheDocument();
    expect(posts()).toEqual(['POST mcp-connection-revoke {"connection_id":"conn_1"}']);
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("si deshacer falla después de revocar: avisa y deja la acción sin casilla", async () => {
    routes["mcp-connection-revoke"] = () => ({ body: { revoked: true } });
    routes["brain-revert-connection"] = () => ({ status: 503, body: { code: "check_failed" } });
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole("checkbox"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Deshacer 1 entrada y desconectar" }));
    expect(await within(dialog).findByText("Desconectamos esta conexión, pero no pudimos deshacer sus entradas. Prueba de nuevo.")).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).queryByRole("checkbox")).toBeNull());
  });

  it("404 connection_not_available: se decide por la lista y queda solo deshacer", async () => {
    routes["mcp-connection-revoke"] = () => ({ status: 404, body: { code: "connection_not_available" } });
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole("checkbox"));
    routes["mcp-connections-list"] = () => ({ body: conns({ connections: [] }) });
    await userEvent.click(within(dialog).getByRole("button", { name: "Deshacer 1 entrada y desconectar" }));
    expect(await within(dialog).findByText(/Esta conexión ya no figura entre tus conexiones/)).toBeInTheDocument();
    expect(posts()).toEqual(['POST mcp-connection-revoke {"connection_id":"conn_1"}']);
    expect(await within(dialog).findByRole("button", { name: "Deshacer 1 entrada" })).toBeInTheDocument();
  });

  it("sin sesión reciente al abrir: el detalle sigue abierto con el panel dentro, sin panel sobre la lista y sin diálogo", async () => {
    routes["brain-count-pending"] = () => ({ body: count({ recent_session: false }) });
    setup();
    const detail = await openDetail();
    await userEvent.click(within(detail).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    const panel = await within(detail).findByTestId("memory-reauth");
    expect(panel).toHaveTextContent("Confirma que eres tú");
    expect(panel).toHaveTextContent("Para deshacer lo que anotó esta conexión, confirma que eres tú.");
    expect(within(panel).getByRole("button", { name: "Confirmar que soy yo" })).toBeInTheDocument();
    expect(screen.getAllByTestId("memory-reauth")).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: "Entrada e1" })).toBe(detail);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(posts()).toHaveLength(0);
  });

  it("reauth_required al confirmar: se cierra el diálogo y se vuelve al detalle con el panel", async () => {
    routes["brain-revert-connection"] = () => ({ status: 401, body: { code: "reauth_required" } });
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole("button", { name: /^Deshacer 1 entrada/ }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    const detail = screen.getByRole("dialog", { name: "Entrada e1" });
    expect(within(detail).getByTestId("memory-reauth")).toBeInTheDocument();
    expect(screen.getAllByTestId("memory-reauth")).toHaveLength(1);
  });

  it("reauth_required: tras cerrar la confirmación, el foco queda en la acción del panel y no vuelve a \"Deshacer todo…\"", async () => {
    routes["brain-revert-connection"] = () => ({ status: 401, body: { code: "reauth_required" } });
    const dialog = await open();
    const scroll = vi.fn();
    const proto = window.HTMLElement.prototype as unknown as { scrollIntoView?: unknown };
    const prev = proto.scrollIntoView;
    proto.scrollIntoView = scroll;
    try {
      await userEvent.click(within(dialog).getByRole("button", { name: /^Deshacer 1 entrada/ }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      const panel = screen.getByTestId("memory-reauth");
      const action = within(panel).getByRole("button", { name: "Confirmar que soy yo" });
      // Radix devuelve el foco en un setTimeout posterior al cierre: se espera a que pase y se comprueba que el panel lo conserva.
      await new Promise((r) => setTimeout(r, 50));
      expect(document.activeElement).toBe(action);
      // Y el panel se vuelve a llevar a la vista después del cierre (en el navegador, ahí Radix desplazaba el cuerpo hasta el disparador).
      expect(scroll).toHaveBeenCalled();
      expect(scroll.mock.contexts.some((c) => c === panel)).toBe(true);
    } finally {
      proto.scrollIntoView = prev;
    }
  });

  it("P3-2: si al volver a pulsar la sesión ya es reciente, el panel desaparece", async () => {
    routes["brain-count-pending"] = () => ({ body: count({ recent_session: false }) });
    setup();
    const detail = await openDetail();
    const btn = within(detail).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" });
    await userEvent.click(btn);
    await within(detail).findByTestId("memory-reauth");
    routes["brain-count-pending"] = () => ({ body: count() });
    await userEvent.click(btn);
    await screen.findByRole("alertdialog");
    expect(screen.queryByTestId("memory-reauth")).toBeNull();
  });

  it("P3-2: tras deshacer con éxito no queda el panel", async () => {
    routes["brain-count-pending"] = () => ({ body: count({ recent_session: false }) });
    routes["brain-revert-connection"] = () => ({ body: { reverted: 1, discarded: 0, skipped: 0, skipped_no_permission: 0, truncated: false, ...stamp } });
    setup();
    const detail = await openDetail();
    const btn = within(detail).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" });
    await userEvent.click(btn);
    await within(detail).findByTestId("memory-reauth");
    routes["brain-count-pending"] = () => ({ body: count() });
    await userEvent.click(btn);
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: /^Deshacer 1 entrada/ }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    expect(screen.queryByTestId("memory-reauth")).toBeNull();
  });

  it("P3-3: si solo se omitió lo editado por una persona, no se cierra en silencio", async () => {
    routes["brain-revert-connection"] = () => ({ body: { reverted: 0, discarded: 0, skipped: 0, skipped_no_permission: 0, skipped_by_person: 1, truncated: false, ...stamp } });
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole("button", { name: /^Deshacer 1 entrada/ }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    expect(h.toast.success.mock.calls[0][0]).toContain("1 entrada que editó una persona de tu equipo se quedó en uso");
  });

  it("P3-3: si no había nada, el aviso lo dice", async () => {
    routes["brain-revert-connection"] = () => ({ body: { reverted: 0, discarded: 0, skipped: 0, skipped_no_permission: 0, truncated: false, ...stamp } });
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole("button", { name: /^Deshacer 1 entrada/ }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    expect(h.toast.success.mock.calls[0][0]).toBe("No había entradas en uso ni propuestas por confirmar de esta conexión.");
  });

  it("la sesión vence con el diálogo abierto: se relee antes de escribir, no hay ninguna escritura y aparece el panel", async () => {
    const dialog = await open();
    routes["brain-count-pending"] = () => ({ body: count({ recent_session: false }) });
    await userEvent.click(within(dialog).getByRole("checkbox"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Deshacer 1 entrada y desconectar" }));
    expect(await screen.findByText("Confirma que eres tú")).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
  });
});
