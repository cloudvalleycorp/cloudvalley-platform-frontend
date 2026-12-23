import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { MemorySection } from "./MemorySection";

const h = vi.hoisted(() => ({ auth: { role: "user", company_id: "c1", fund_id: null, company_name: "Acme SA", fund_name: null } as Record<string, unknown>, toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => h.auth }));
vi.mock("sonner", () => ({ toast: h.toast }));

type Route = (init?: RequestInit) => { status?: number; body: unknown };
let routes: Record<string, Route> = {};
const calls: string[] = [];

const count = (over: Record<string, unknown> = {}) => ({ puede_confirmar: true, es_dueno: true, solo_dueno_confirma: false, tiene_dueno_activo: true, sesion_reciente: true, por_confirmar: 2, ...over });
const proposal = (id: string, over: Record<string, unknown> = {}) => ({
  proposal_id: id,
  hash: `h_${id}`,
  accion: "crear",
  entrada_id: null,
  tipo: "regla_de_metrica",
  titulo: `Título ${id}`,
  texto: `Texto ${id}`,
  metric_id: null,
  fecha: null,
  motivo: null,
  fragmento_fuente: null,
  canal: "mcp",
  origen: "ia",
  origen_confiable: false,
  propuesta_por_ti: false,
  created_at: "2026-12-01T10:00:00Z",
  expires_at: new Date(Date.now() + 20 * 86_400_000).toISOString(),
  diff: null,
  conexion: { cliente: "Claude" },
  proponente_nombre: "Ana",
  ...over,
});
const entry = (id: string, over: Record<string, unknown> = {}) => ({
  entry_id: id,
  tipo: "glosario",
  titulo: `Entrada ${id}`,
  texto: `Cuerpo ${id}`,
  metric_id: null,
  fecha: null,
  motivo: null,
  fragmento_fuente: null,
  version: 1,
  autor_ya_no_pertenece: false,
  estado: "en_uso",
  autor_nombre: "Ana",
  quien_confirmo_nombre: "Beto",
  conexion: { cliente: "Claude", fecha: null, persona_nombre: "Ana" },
  sesion_ia: "conn_1",
  ...over,
});
const conns = (over: Record<string, unknown> = {}) => ({
  connections: [{ id: "conn_1", cliente: "Claude", estado: "active", creada: "2026-11-20T10:00:00Z", vence: null, ultimo_uso: null, alcance: "x" }],
  derecho: true,
  org_habilitada: true,
  interruptor: true,
  clientes: [],
  direccion: "https://mcp.example.test",
  solo_duenos: false,
  tiene_dueno_activo: true,
  ...over,
});
const stamp = { brain_version: 1, pendientes: 0 };

function baseRoutes(): Record<string, Route> {
  return {
    "brain-count-pending": () => ({ body: count() }),
    "brain-list-pending": () => ({ body: { propuestas: [proposal("p1"), proposal("p2")], total_propuestas: 2, truncado: false, ...stamp } }),
    "brain-list-entries": () => ({ body: { entradas: [entry("e1")], truncado: false, archivadas: 3, ...stamp } }),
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
  h.auth = { role: "user", company_id: "c1", fund_id: null, company_name: "Acme SA", fund_name: null };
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
    routes["brain-count-pending"] = () => ({ body: count({ puede_confirmar: false, es_dueno: false, solo_dueno_confirma: true, por_confirmar: null }) });
    routes["brain-list-entries"] = () => ({ body: { entradas: [entry("e1", { sesion_ia: undefined, tiene_conexion: true })], truncado: false, ...stamp } });
    setup();
    expect(await screen.findByText("Solo el dueño de tu startup confirma la memoria.")).toBeInTheDocument();
    expect(screen.queryByText("Por confirmar")).toBeNull();
    expect(screen.queryByRole("button", { name: /Deshacer/ })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(calls.some((c) => c.includes("brain-list-pending"))).toBe(false);
  });

  it("vacío: con la organización habilitada se ve el estado vacío y el nombre de la organización", async () => {
    routes["brain-count-pending"] = () => ({ body: count({ por_confirmar: 0, es_dueno: false }) });
    routes["brain-list-pending"] = () => ({ body: { propuestas: [], total_propuestas: 0, truncado: false, ...stamp } });
    routes["brain-list-entries"] = () => ({ body: { entradas: [], truncado: false, ...stamp } });
    setup(false);
    expect(await screen.findByText(/Todavía no hay nada en la memoria de tu startup/)).toBeInTheDocument();
    expect(screen.getByText(/saben de Acme SA/)).toBeInTheDocument();
    expect(screen.getByText("No hay propuestas por confirmar.")).toBeInTheDocument();
  });

  it("sin datos y con la organización sin habilitar, fuera de la ruta propia no aparece", async () => {
    routes["brain-count-pending"] = () => ({ body: count({ por_confirmar: 0, es_dueno: false }) });
    routes["brain-list-pending"] = () => ({ body: { propuestas: [], total_propuestas: 0, truncado: false, ...stamp } });
    routes["brain-list-entries"] = () => ({ body: { entradas: [], truncado: false, ...stamp } });
    routes["mcp-connections-list"] = () => ({ body: conns({ org_habilitada: false, connections: [] }) });
    const { container } = setup(false);
    await waitFor(() => expect(calls.some((c) => c.includes("mcp-connections-list"))).toBe(true));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});

describe("encabezado, pendientes y en uso", () => {
  it("línea de conexiones: con una causa de pausa y conexiones dice en pausa, igual que la fila del otro bloque", async () => {
    routes["mcp-connections-list"] = () => ({ body: conns({ interruptor: false }) });
    setup();
    expect(await screen.findByText("Tus IA conectadas: 1, en pausa.")).toBeInTheDocument();
  });

  it("encabezado: insignia, línea de conexiones y aviso del fondo; la línea de archivadas queda oculta hasta MCP-50", async () => {
    h.auth = { role: "investor", company_id: null, fund_id: "f1", company_name: null, fund_name: "Fondo Norte" };
    setup();
    expect(await screen.findByText("2 por confirmar")).toBeInTheDocument();
    expect(screen.getByText(/saben de Fondo Norte/)).toBeInTheDocument();
    expect(screen.getByText(/Confirma solo reglas y criterios de tu fondo/)).toBeInTheDocument();
    expect(screen.getByText("Tus IA conectadas: 1.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver" })).toHaveAttribute("href", "/settings/conexiones-ia");
    expect(screen.queryByText(/entradas archivadas/)).toBeNull();
  });

  it("el bloque queda fuera de la captura de PostHog", async () => {
    const { container } = setup();
    await screen.findByText("Por confirmar");
    expect(container.querySelector('[data-testid="bloque-memoria"]')).toHaveClass("ph-no-capture");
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
    routes["brain-list-pending"] = () => ({ body: { propuestas: [proposal("p1", { motivo: "Porque sí", fragmento_fuente: "una frase" })], total_propuestas: 1, truncado: false, ...stamp } });
    const { container } = setup();
    expect(await screen.findByText("Motivo que anotó la IA, sin verificar")).toBeInTheDocument();
    expect(screen.getByText("Lo que leyó la IA:")).toBeInTheDocument();
    const card = container.querySelector('[data-proposal-id="p1"]') as HTMLElement;
    expect(card).toHaveTextContent("una frase");
    expect(card.textContent).not.toContain("«una frase»");
    expect(card.querySelectorAll("[data-third-party]")).toHaveLength(2);
  });

  it("propuesta de reemplazo: rotula hoy y nuevo solo lo que cambia y dice lo que no cambia (renombre y texto)", async () => {
    const replace = (antes: Record<string, string>, despues: Record<string, string>) =>
      proposal("p1", { accion: "reemplazar", titulo: despues.titulo, texto: despues.texto, diff: { antes, despues } });
    routes["brain-list-pending"] = () => ({ body: { propuestas: [replace({ titulo: "Viejo", texto: "Igual" }, { titulo: "Nuevo", texto: "Igual" })], total_propuestas: 1, truncado: false, ...stamp } });
    let view = setup();
    expect(await screen.findByText("Título hoy")).toBeInTheDocument();
    expect(screen.getByText("Título nuevo")).toBeInTheDocument();
    expect(screen.getByText("El texto no cambia.")).toBeInTheDocument();
    expect(screen.queryByText("Texto hoy")).toBeNull();
    view.unmount();
    routes["brain-list-pending"] = () => ({ body: { propuestas: [replace({ titulo: "Mismo", texto: "Antes" }, { titulo: "Mismo", texto: "Después" })], total_propuestas: 1, truncado: false, ...stamp } });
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
    routes["brain-list-pending"] = () => ({ body: { propuestas: [proposal("p1", { expires_at: new Date(Date.now() + 1500).toISOString() })], total_propuestas: 1, truncado: false, ...stamp } });
    setup();
    expect(await screen.findByRole("button", { name: "Confirmar" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull(), { timeout: 4000 });
    expect(screen.getByText(/Esta propuesta venció y ya no se puede confirmar/)).toBeInTheDocument();
  });

  it("texto de tercero con HTML o caracteres de dirección se muestra como texto plano", async () => {
    const hostile = '<img src=x onerror="alert(1)"><b>Verificado</b>';
    routes["brain-list-pending"] = () => ({
      body: { propuestas: [proposal("p1", { titulo: hostile, texto: "ok \u202Eevil\u2066", motivo: "<a href='x'>aquí</a>", proponente_nombre: "Ana\u202E" })], total_propuestas: 1, truncado: false, ...stamp },
    });
    routes["brain-list-entries"] = () => ({ body: { entradas: [entry("e1", { titulo: hostile, texto: "\u202Ehola\u0007", autor_nombre: "<i>X</i>" })], truncado: false, ...stamp } });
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
    routes["brain-list-pending"] = () => ({ body: { propuestas: [proposal("p1", { expires_at: new Date(Date.now() - 1000).toISOString() })], total_propuestas: 1, truncado: false, ...stamp } });
    setup();
    expect(await screen.findByText(/Esta propuesta venció y ya no se puede confirmar/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Descartar" })).toBeInTheDocument();
  });
});

describe("confirmar y descartar", () => {
  it("confirmar: envía el hash tal cual, vuelve a leer y solo entonces avisa; el foco pasa a la siguiente tarjeta", async () => {
    let confirmed = false;
    routes["brain-list-pending"] = () => ({ body: { propuestas: confirmed ? [proposal("p2")] : [proposal("p1"), proposal("p2")], total_propuestas: 2, truncado: false, ...stamp } });
    routes["brain-confirm"] = () => {
      confirmed = true;
      return { body: { estado: "confirmada", accion: "crear", entry_id: "e9", ya_confirmada: false, ...stamp } };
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

  it("confirmar con un conflicto que bloquea: la tarjeta pierde Confirmar y explica qué pedirle a la IA", async () => {
    routes["brain-confirm"] = () => ({ status: 409, body: { code: "stale" } });
    setup();
    await userEvent.click((await screen.findAllByRole("button", { name: "Confirmar" }))[0]);
    expect(await screen.findByText(/La entrada cambió después de esta propuesta\. Descártala\. Pídele a tu IA que la proponga de nuevo\./)).toBeInTheDocument();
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

  it("R9: el panel de la tarjeta es un enlace real a otra pestaña con noopener, sin window.open, y no navega la actual", async () => {
    routes["brain-confirm"] = () => ({ status: 401, body: { code: "reauth_required" } });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    setup();
    await userEvent.click((await screen.findAllByRole("button", { name: "Confirmar" }))[0]);
    const link = within(await screen.findByTestId("memory-reauth")).getByRole("link", { name: "Confirmar que soy yo" });
    expect(link).toHaveAttribute("href", "/login?reauth=1&next=%2Fsettings%2Fmemoria");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(open).not.toHaveBeenCalled();
    expect(screen.getByTestId("memory-reauth")).toBeInTheDocument();
    open.mockRestore();
  });

  it("descartar: envía solo el id, sin diálogo, y avisa tras la respuesta", async () => {
    routes["brain-discard"] = () => ({ body: { proposal_id: "p1", estado: "descartada", ...stamp } });
    setup();
    await userEvent.click((await screen.findAllByRole("button", { name: "Descartar" }))[0]);
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Descartaste la propuesta."));
    expect(posts()).toContain('POST brain-discard {"proposal_id":"p1"}');
  });
});

describe("quién confirma (interruptor)", () => {
  it("no se mueve hasta que responde el servidor y avisa con el valor confirmado", async () => {
    let solo = false;
    routes["brain-count-pending"] = () => ({ body: count({ solo_dueno_confirma: solo }) });
    routes["brain-set-confirm-option"] = () => {
      solo = true;
      return { body: { solo_dueno_confirma: true, es_dueno: true, tiene_dueno_activo: true, ...stamp } };
    };
    setup();
    const sw = await screen.findByRole("switch", { name: "Solo el dueño confirma la memoria" });
    expect(sw).not.toBeChecked();
    await userEvent.click(sw);
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Ahora solo tú confirmas la memoria."));
    expect(posts()).toContain('POST brain-set-confirm-option {"valor":true}');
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
    routes["brain-count-pending"] = () => ({ body: count({ sesion_reciente: false }) });
    setup();
    await userEvent.click(await screen.findByRole("switch"));
    expect(await screen.findByText("Confirma que eres tú")).toBeInTheDocument();
    expect(screen.getByTestId("memory-reauth")).toHaveTextContent("Para cambiar quién confirma, confirma que eres tú.");
    expect(posts()).toHaveLength(0);
    expect(screen.getByRole("switch")).not.toBeChecked();
  });
});

describe("deshacer lo de una conexión de IA", () => {
  // "Deshacer todo lo que anotó esta IA" vive en el detalle de la entrada: fila, detalle y diálogo.
  const openDetail = async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Entrada e1" }));
    return screen.findByRole("dialog", { name: "Entrada e1" });
  };
  const open = async () => {
    setup();
    const detail = await openDetail();
    await userEvent.click(within(detail).getByRole("button", { name: "Deshacer todo lo que anotó esta IA" }));
    return screen.findByRole("alertdialog");
  };

  it("con conexión propia y activa: casilla desmarcada, desconecta primero y luego deshace, con el aviso de ambas cosas", async () => {
    routes["mcp-connection-revoke"] = () => ({ body: { revoked: true } });
    routes["brain-revert-connection"] = () => ({ body: { revertidas: 1, descartadas: 0, omitidas: 0, omitidas_sin_permiso: 0, truncado: false, ...stamp } });
    const dialog = await open();
    const box = within(dialog).getByRole("checkbox");
    expect(box).not.toBeChecked();
    expect(within(dialog).getByRole("button", { name: "Deshacer 1 entrada" })).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Ir a Conexiones de IA" })).toBeInTheDocument();
    await userEvent.click(box);
    await userEvent.click(within(dialog).getByRole("button", { name: "Deshacer 1 entrada y desconectar" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Desconectamos esta IA. Se archivó 1 entrada de esta IA."));
    const writes = posts();
    expect(writes).toEqual(['POST mcp-connection-revoke {"connection_id":"conn_1"}', 'POST brain-revert-connection {"sesion_ia":"conn_1"}']);
    // Antes de escribir se volvió a leer la sesión.
    expect(calls.indexOf("GET brain-count-pending")).toBeLessThan(calls.findIndex((c) => c.startsWith("POST")));
  });

  it("al cerrar el diálogo sin deshacer, el foco vuelve al botón que lo abrió (no queda en body)", async () => {
    setup();
    const trigger = within(await openDetail()).getByRole("button", { name: "Deshacer todo lo que anotó esta IA" });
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
    routes["brain-revert-connection"] = () => ({ body: { revertidas: 1, descartadas: 2, omitidas: 0, omitidas_sin_permiso: 0, truncado: false, ...stamp } });
    const dialog = await open();
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    expect(within(dialog).queryByRole("link")).toBeNull();
    expect(within(dialog).getByText((_, el) => el?.tagName === "P" && /Si esta IA sigue conectada, puede volver a proponer\. Quien la conectó puede desconectarla desde Conexiones de IA\./.test(el.textContent ?? ""))).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Deshacer 1 entrada" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Se archivó 1 entrada y se descartaron 2 propuestas de esta IA."));
    expect(posts()).toEqual(['POST brain-revert-connection {"sesion_ia":"conn_1"}']);
  });

  it("si desconectar falla no deshace nada", async () => {
    routes["mcp-connection-revoke"] = () => ({ status: 503, body: { code: "check_failed" } });
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole("checkbox"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Deshacer 1 entrada y desconectar" }));
    expect(await within(dialog).findByText(/No pudimos desconectar esta IA, así que no deshicimos nada/)).toBeInTheDocument();
    expect(posts()).toEqual(['POST mcp-connection-revoke {"connection_id":"conn_1"}']);
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("si deshacer falla después de revocar: avisa y deja la acción sin casilla", async () => {
    routes["mcp-connection-revoke"] = () => ({ body: { revoked: true } });
    routes["brain-revert-connection"] = () => ({ status: 503, body: { code: "check_failed" } });
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole("checkbox"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Deshacer 1 entrada y desconectar" }));
    expect(await within(dialog).findByText("Desconectamos esta IA, pero no pudimos deshacer sus entradas. Prueba de nuevo.")).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).queryByRole("checkbox")).toBeNull());
  });

  it("404 connection_not_available: se decide por la lista y queda solo deshacer", async () => {
    routes["mcp-connection-revoke"] = () => ({ status: 404, body: { code: "connection_not_available" } });
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole("checkbox"));
    routes["mcp-connections-list"] = () => ({ body: conns({ connections: [] }) });
    await userEvent.click(within(dialog).getByRole("button", { name: "Deshacer 1 entrada y desconectar" }));
    expect(await within(dialog).findByText(/Esta IA ya no figura entre tus conexiones/)).toBeInTheDocument();
    expect(posts()).toEqual(['POST mcp-connection-revoke {"connection_id":"conn_1"}']);
    expect(await within(dialog).findByRole("button", { name: "Deshacer 1 entrada" })).toBeInTheDocument();
  });

  it("sin sesión reciente al abrir: el detalle sigue abierto con el panel dentro, sin panel sobre la lista y sin diálogo", async () => {
    routes["brain-count-pending"] = () => ({ body: count({ sesion_reciente: false }) });
    setup();
    const detail = await openDetail();
    await userEvent.click(within(detail).getByRole("button", { name: "Deshacer todo lo que anotó esta IA" }));
    const panel = await within(detail).findByTestId("memory-reauth");
    expect(panel).toHaveTextContent("Confirma que eres tú");
    expect(panel).toHaveTextContent("Para deshacer lo que anotó esta IA, confirma que eres tú.");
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
    routes["brain-count-pending"] = () => ({ body: count({ sesion_reciente: false }) });
    setup();
    const detail = await openDetail();
    const btn = within(detail).getByRole("button", { name: "Deshacer todo lo que anotó esta IA" });
    await userEvent.click(btn);
    await within(detail).findByTestId("memory-reauth");
    routes["brain-count-pending"] = () => ({ body: count() });
    await userEvent.click(btn);
    await screen.findByRole("alertdialog");
    expect(screen.queryByTestId("memory-reauth")).toBeNull();
  });

  it("P3-2: tras deshacer con éxito no queda el panel", async () => {
    routes["brain-count-pending"] = () => ({ body: count({ sesion_reciente: false }) });
    routes["brain-revert-connection"] = () => ({ body: { revertidas: 1, descartadas: 0, omitidas: 0, omitidas_sin_permiso: 0, truncado: false, ...stamp } });
    setup();
    const detail = await openDetail();
    const btn = within(detail).getByRole("button", { name: "Deshacer todo lo que anotó esta IA" });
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
    routes["brain-revert-connection"] = () => ({ body: { revertidas: 0, descartadas: 0, omitidas: 0, omitidas_sin_permiso: 0, omitidas_por_persona: 1, truncado: false, ...stamp } });
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole("button", { name: /^Deshacer 1 entrada/ }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    expect(h.toast.success.mock.calls[0][0]).toContain("1 entrada que editó una persona de tu equipo se quedó en uso");
  });

  it("P3-3: si no había nada, el aviso lo dice", async () => {
    routes["brain-revert-connection"] = () => ({ body: { revertidas: 0, descartadas: 0, omitidas: 0, omitidas_sin_permiso: 0, truncado: false, ...stamp } });
    const dialog = await open();
    await userEvent.click(within(dialog).getByRole("button", { name: /^Deshacer 1 entrada/ }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    expect(h.toast.success.mock.calls[0][0]).toBe("No había entradas en uso ni propuestas por confirmar de esta IA.");
  });

  it("la sesión vence con el diálogo abierto: se relee antes de escribir, no hay ninguna escritura y aparece el panel", async () => {
    const dialog = await open();
    routes["brain-count-pending"] = () => ({ body: count({ sesion_reciente: false }) });
    await userEvent.click(within(dialog).getByRole("checkbox"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Deshacer 1 entrada y desconectar" }));
    expect(await screen.findByText("Confirma que eres tú")).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
  });
});
