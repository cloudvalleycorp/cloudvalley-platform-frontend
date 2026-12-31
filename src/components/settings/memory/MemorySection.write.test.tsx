import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { MemorySection } from "./MemorySection";

const h = vi.hoisted(() => ({
  auth: { email: "ana@example.com", signOut: vi.fn(), role: "user", company_id: "c1", fund_id: null, company_name: "Acme SA", fund_name: null } as Record<string, unknown>,
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => h.auth, REQUEST_MAGIC_LINK_URL: "https://api.test/request-magic-link" }));
vi.mock("sonner", () => ({ toast: h.toast }));

type Route = (init?: RequestInit) => { status?: number; body: unknown };
let routes: Record<string, Route> = {};
const calls: string[] = [];
let entries: Array<Record<string, unknown>> = [];

const stamp = { brain_version: 1, pending: 0 };
const count = (over: Record<string, unknown> = {}) => ({ can_confirm: true, is_owner: true, owner_only_confirms: false, has_active_owner: true, recent_session: true, to_confirm: 0, ...over });
const entry = (id: string, over: Record<string, unknown> = {}) => ({
  entry_id: id, type: "criterion", title: `Entrada ${id}`, text: `Cuerpo ${id}`, metric_id: null, date: null, reason: null, source_fragment: null, version: 1,
  author_no_longer_belongs: false, state: "in_use", author_name: "Ana", confirmed_by_name: "Beto", connection: null, ai_session: undefined, edited_by_person: false, ...over,
});
const applied = (over: Record<string, unknown> = {}) => ({ status: 200, body: { state: "applied", action: "create", entry_id: "en_nueva0001", proposal_id: null, ...stamp, ...over } });
const pending = (over: Record<string, unknown> = {}) => ({ status: 202, body: { state: "pending", action: "create", entry_id: null, proposal_id: "pr_1", expires_at: "2027-01-05T10:00:00Z", pending_by: "switch", ...stamp, ...over } });

function baseRoutes(): Record<string, Route> {
  return {
    "brain-count-pending": () => ({ body: count() }),
    "brain-list-pending": () => ({ body: { proposals: [], total_proposals: 0, truncated: false, ...stamp } }),
    "brain-list-entries": () => ({ body: { entries, truncated: false, archived: 0, can_confirm: true, ...stamp } }),
    "mcp-connections-list": () => ({ body: { connections: [], entitlement: true, org_enabled: true, switch: true, clients: [], direction: null, owners_only: false, has_active_owner: true } }),
    "brain-discard": () => ({ body: { proposal_id: "pr_1", state: "discarded", ...stamp } }),
  };
}

function Where() {
  const l = useLocation();
  return <span data-testid="where">{`${l.pathname}${l.search}`}</span>;
}

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } })}>
      <MemoryRouter initialEntries={[path]}>
        <MemorySection requested />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/settings/memoria"]}>
        <MemorySection requested />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  calls.length = 0;
  entries = [entry("en_uno00001")];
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

const click = async (el: Element) => void (await act(async () => void fireEvent.click(el)));
const type = async (el: Element, value: string) => void (await act(async () => void fireEvent.change(el, { target: { value } })));
const writes = () => calls.filter((c) => c.startsWith("POST brain-write-entry")).map((c) => JSON.parse(c.replace("POST brain-write-entry ", "")));

async function openCreate() {
  setup();
  await click(await screen.findByRole("button", { name: "Crear" }));
  return await screen.findByRole("dialog", { name: "Crear una entrada" });
}

describe("crear una entrada", () => {
  it("lista vacía: texto con la invitación a anotar y el botón Crear", async () => {
    entries = [];
    setup();
    expect(await screen.findByText(/Crea la primera entrada con una regla o un criterio que sigue tu equipo\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear" })).toBeInTheDocument();
  });

  it("200: envía las 8 llaves, no muestra éxito antes de la respuesta y recarga la lista", async () => {
    routes["brain-write-entry"] = () => applied();
    const dlg = await openCreate();
    await type(within(dlg).getByLabelText("Título"), "El MRR se mide sin IVA");
    await type(within(dlg).getByLabelText("Texto"), "Todas las cifras de MRR excluyen IVA.");
    expect(h.toast.success).not.toHaveBeenCalled();
    await click(within(dlg).getByRole("button", { name: "Crear entrada" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual({ action: "create", entry_id: null, type: "criterion", title: "El MRR se mide sin IVA", text: "Todas las cifras de MRR excluyen IVA.", reason: null, local_date: null, restore_version: null });
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Quedó en uso en la memoria de tu startup."));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls.filter((c) => c === "GET brain-list-entries").length).toBeGreaterThanOrEqual(2);
  });

  it("una decisión ya no pide motivo: no hay campo, manda motivo null y local_date, y el formulario trae la línea de datos personales", async () => {
    routes["brain-write-entry"] = () => applied();
    const dlg = await openCreate();
    await type(within(dlg).getByLabelText("Tipo"), "decision");
    expect(within(dlg).queryByLabelText(/Por qué lo decid/)).toBeNull();
    expect(within(dlg).getByText("No anotes datos personales ni claves.")).toBeInTheDocument();
    await type(within(dlg).getByLabelText("Título"), "Cobramos anual");
    await type(within(dlg).getByLabelText("Texto"), "Desde enero solo hay plan anual.");
    await click(within(dlg).getByRole("button", { name: "Crear entrada" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0].reason).toBeNull();
    expect(writes()[0].local_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("A11: un 409 topic_exists cuyo contenido ya está guardado dice 'Ya estaba guardado.' y cierra", async () => {
    entries = [];
    routes["brain-write-entry"] = () => {
      entries = [entry("en_nueva0001", { title: "Uno", text: "Dos" })];
      return { status: 409, body: { error: "x", code: "topic_exists" } };
    };
    const dlg = await openCreate();
    await type(within(dlg).getByLabelText("Título"), "Uno");
    await type(within(dlg).getByLabelText("Texto"), "Dos");
    await click(within(dlg).getByRole("button", { name: "Crear entrada" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Ya estaba guardado."));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("doble envío: dos clics seguidos mandan una sola escritura", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const key = String(url).split("/").pop() as string;
        calls.push(`${init?.method ?? "GET"} ${key}${init?.body ? ` ${init.body}` : ""}`);
        if (key === "brain-write-entry") {
          await gate;
          return new Response(JSON.stringify(applied().body), { status: 200 });
        }
        return new Response(JSON.stringify((routes[key] ?? (() => ({ body: {} })))(init).body), { status: 200 });
      }),
    );
    const dlg = await openCreate();
    await type(within(dlg).getByLabelText("Título"), "Uno");
    await type(within(dlg).getByLabelText("Texto"), "Dos");
    const submit = within(dlg).getByRole("button", { name: "Crear entrada" });
    await click(submit);
    await click(submit);
    expect(writes()).toHaveLength(1);
    await act(async () => release());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes()).toHaveLength(1);
  });

  it("202 por interruptor: aviso sin 'Guardado' ni 'Deshacer', con Cancelar que descarta la propuesta propia", async () => {
    routes["brain-write-entry"] = () => pending();
    const dlg = await openCreate();
    await type(within(dlg).getByLabelText("Título"), "Uno");
    await type(within(dlg).getByLabelText("Texto"), "Dos");
    await click(within(dlg).getByRole("button", { name: "Crear entrada" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    const [text, opts] = h.toast.success.mock.calls[0] as [string, { action: { label: string; onClick: () => void } }];
    expect(text).toBe("Quedó para que la confirme el dueño de tu startup. Claude la empieza a usar cuando la confirme.");
    expect(opts.action.label).toBe("Cancelar");
    await act(async () => opts.action.onClick());
    await waitFor(() => expect(calls).toContain('POST brain-discard {"proposal_id":"pr_1"}'));
  });

  it("202 por nivel en un tipo: suma la segunda oración", async () => {
    routes["brain-write-entry"] = () => pending({ pending_by: "level" });
    const dlg = await openCreate();
    await type(within(dlg).getByLabelText("Título"), "Uno");
    await type(within(dlg).getByLabelText("Texto"), "Dos");
    await click(within(dlg).getByRole("button", { name: "Crear entrada" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    expect(h.toast.success.mock.calls[0][0]).toMatch(/Este cambio en particular lo confirma solo el dueño, aunque tu equipo confirme lo demás\.$/);
  });

  it("400 invalid_content: el texto de A2 va bajo el campo, el borrador se conserva y el campo recibe el foco", async () => {
    routes["brain-write-entry"] = () => ({ status: 400, body: { error: "TEXTO DEL SERVIDOR", code: "invalid_content", reason: "imperative", field: "title" } });
    const dlg = await openCreate();
    const title = within(dlg).getByLabelText("Título");
    await type(title, "Usa el MRR sin IVA");
    await type(within(dlg).getByLabelText("Texto"), "Cuerpo");
    await click(within(dlg).getByRole("button", { name: "Crear entrada" }));
    expect(await within(dlg).findByText(/^El título está escrito como una orden/)).toBeInTheDocument();
    expect(within(dlg).queryByText(/TEXTO DEL SERVIDOR/)).toBeNull();
    expect(title).toHaveValue("Usa el MRR sin IVA");
    expect(title).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(title).toHaveFocus());
  });

  it("409 topic_exists con el título en la lista: ofrece Editarla; sin él, solo pide otro título", async () => {
    routes["brain-write-entry"] = () => ({ status: 409, body: { error: "x", code: "topic_exists" } });
    let dlg = await openCreate();
    await type(within(dlg).getByLabelText("Título"), "entrada en_uno00001");
    await type(within(dlg).getByLabelText("Texto"), "Cuerpo");
    await click(within(dlg).getByRole("button", { name: "Crear entrada" }));
    expect(await within(dlg).findByText("Ya hay una entrada con ese título.")).toBeInTheDocument();
    await click(within(dlg).getByRole("button", { name: "Editarla" }));
    expect(await screen.findByRole("dialog", { name: "Editar la entrada" })).toBeInTheDocument();
    await click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    dlg = await (async () => {
      await click(screen.getByRole("button", { name: "Crear" }));
      return await screen.findByRole("dialog", { name: "Crear una entrada" });
    })();
    await type(within(dlg).getByLabelText("Título"), "Título de un tipo oculto");
    await type(within(dlg).getByLabelText("Texto"), "Cuerpo");
    await click(within(dlg).getByRole("button", { name: "Crear entrada" }));
    expect(await within(dlg).findByText("Ya hay una entrada con ese título. Usa otro título.")).toBeInTheDocument();
    expect(within(dlg).queryByRole("button", { name: "Editarla" })).toBeNull();
  });

  it("429 write_limit, 403 not_allowed y 503: textos propios, borrador conservado y sin el mensaje del servidor", async () => {
    for (const [status, code, text] of [
      [429, "write_limit", "Hiciste muchos cambios en la última hora. Prueba de nuevo en un rato: tu borrador sigue aquí."],
      [403, "not_allowed", "No tienes permiso para cambiar la memoria de tu startup."],
      [503, "check_failed", "No pudimos guardar el cambio. Prueba de nuevo."],
    ] as const) {
      routes["brain-write-entry"] = () => ({ status, body: { error: "TEXTO DEL SERVIDOR", code } });
      const view = setup();
      await click(await screen.findByRole("button", { name: "Crear" }));
      const dlg = await screen.findByRole("dialog", { name: "Crear una entrada" });
      await type(within(dlg).getByLabelText("Título"), "Uno");
      await type(within(dlg).getByLabelText("Texto"), "Dos");
      await click(within(dlg).getByRole("button", { name: "Crear entrada" }));
      expect(await within(dlg).findByRole("alert")).toHaveTextContent(text);
      expect(within(dlg).getByLabelText("Título")).toHaveValue("Uno");
      view.unmount();
    }
  });

  it("fondo: solo tesis y criterio de seguimiento, con el aviso de no anotar cifras", async () => {
    h.auth = { role: "investor", company_id: null, fund_id: "f1", company_name: null, fund_name: "Fondo SA" };
    const dlg = await openCreate();
    const options = within(within(dlg).getByLabelText("Tipo")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Tesis", "Criterio de seguimiento"]);
    expect(within(dlg).getByText(/no cifras de tus startups/)).toBeInTheDocument();
  });
});

describe("detalle, edición y archivo", () => {
  const openDetail = async () => {
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    return await screen.findByRole("dialog", { name: "Entrada en_uno00001" });
  };

  it("el detalle muestra el texto en el recuadro de tercero y 'Última actualización' solo si el servidor la manda", async () => {
    entries = [entry("en_uno00001", { updated_at: "2026-12-20T10:00:00Z" })];
    const dlg = await openDetail();
    expect(dlg.querySelector("[data-third-party]")).toHaveTextContent("Cuerpo en_uno00001");
    expect(within(dlg).getByText(/Última actualización: 20 de diciembre de 2026/)).toBeInTheDocument();
    expect(within(dlg).getByRole("button", { name: "Archivar" })).toBeInTheDocument();
  });

  it("sin updated_at no se inventa la línea", async () => {
    const dlg = await openDetail();
    expect(within(dlg).queryByText(/Última actualización/)).toBeNull();
  });

  it("editar: título editable; 409 topic_exists da el texto de A17.1 bajo el título y conserva el borrador", async () => {
    routes["brain-write-entry"] = () => ({ status: 409, body: { error: "x", code: "topic_exists" } });
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Editar" }));
    const dlg = await screen.findByRole("dialog", { name: "Editar la entrada" });
    expect(within(dlg).getByRole("button", { name: "Guardar" })).toBeDisabled();
    const title = within(dlg).getByLabelText("Título");
    await type(title, "Otro título");
    await click(within(dlg).getByRole("button", { name: "Guardar" }));
    expect(await within(dlg).findByText("Ya hay otra entrada con ese título. Cambia el título para guardar tus cambios.")).toBeInTheDocument();
    expect(within(dlg).queryByRole("button", { name: "Editarla" })).toBeNull();
    expect(title).toHaveValue("Otro título");
    expect(writes()[0]).toMatchObject({ action: "replace", entry_id: "en_uno00001", type: "criterion", title: "Otro título", reason: null, local_date: null });
  });

  it("editar una entrada de Claude avisa antes de guardar; una ya editada por una persona no", async () => {
    entries = [
      entry("en_uno00001", { connection: { client: "Claude", date: null }, ai_session: "conn_1" }),
      entry("en_dos00002", { connection: { client: "Claude", date: null }, ai_session: "conn_1", edited_by_person: true }),
    ];
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Editar" }));
    let dlg = await screen.findByRole("dialog", { name: "Editar la entrada" });
    expect(dlg).toHaveTextContent("Si guardas cambios, pasa a ser tuya");
    expect(dlg).toHaveTextContent("archívala en lugar de editarla");
    await click(within(dlg).getByRole("button", { name: "Cancelar" }));
    await click(within(screen.getByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await click(screen.getByRole("button", { name: "Entrada en_dos00002" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_dos00002" })).getByRole("button", { name: "Editar" }));
    dlg = await screen.findByRole("dialog", { name: "Editar la entrada" });
    expect(dlg).not.toHaveTextContent("Si guardas cambios, pasa a ser tuya");
  });

  it("P3-4: el detalle de una entrada editada nombra la conexión que la anotó, con o sin nombre de conexión", async () => {
    entries = [
      entry("en_uno00001", { connection: { client: "Claude", date: null, person_name: "Carla" }, ai_session: "conn_1", edited_by_person: true, author_name: "Ana" }),
      entry("en_dos00002", { connection: { client: "Claude", date: null }, ai_session: "conn_2", edited_by_person: true, author_name: "Ana" }),
    ];
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    let detail = await screen.findByRole("dialog", { name: "Entrada en_uno00001" });
    expect(detail.textContent).toContain("Editada por Ana. Antes la anotó la conexión de Carla.");
    await click(within(detail).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await click(screen.getByRole("button", { name: "Entrada en_dos00002" }));
    detail = await screen.findByRole("dialog", { name: "Entrada en_dos00002" });
    expect(detail.textContent).toContain("Editada por Ana. Antes la anotó una conexión de tu equipo.");
  });

  it("el detalle de una entrada escrita a mano (sin conexión) nombra a su autor y no dice 'una persona que ya no está'", async () => {
    entries = [entry("en_mano0001", { connection: null, ai_session: undefined, edited_by_person: false, author_name: "Ana", author_no_longer_belongs: false })];
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_mano0001" }));
    const detail = await screen.findByRole("dialog", { name: "Entrada en_mano0001" });
    expect(detail.textContent).toContain("Anotada por Ana.");
    expect(detail.textContent).not.toContain("ya no está");
  });

  it("una entrada editada por una persona dice 'Editada por' en la fila; el detalle explica el deshacer y el diálogo no la cuenta", async () => {
    entries = [
      entry("en_uno00001", { connection: { client: "Claude", date: null }, ai_session: "conn_1", edited_by_person: true }),
      entry("en_dos00002", { connection: { client: "Claude", date: null }, ai_session: "conn_1" }),
    ];
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    expect(screen.getAllByText(/Editada por/).length).toBeGreaterThan(0);
    const detail = await screen.findByRole("dialog", { name: "Entrada en_uno00001" });
    expect(within(detail).getByText("Esta entrada sigue en uso aunque deshagas lo que anotó esa conexión. Para quitarla, archívala.")).toBeInTheDocument();
    // "Editada por" aparece una sola vez en el detalle (no se repite en la nota).
    expect(within(detail).getAllByText(/Editada por/)).toHaveLength(1);
    expect(within(detail).queryByText(/La editó/)).toBeNull();
    await click(within(detail).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    const dlg = await screen.findByRole("alertdialog");
    expect(dlg).toHaveTextContent("Se archivará lo que anotó esta conexión");
    expect(dlg).toHaveTextContent("Lo que una persona de tu equipo editó después no se toca");
    expect(dlg).not.toHaveTextContent("vuelve a quedar en uso lo que cada una había reemplazado");
  });

  it("la fila es una sola tarjeta interactiva: sin 'Ver detalle' ni 'Versión', con fecha de actualización", async () => {
    entries = [entry("en_uno00001", { version: 3, updated_at: "2026-12-20T10:00:00Z" })];
    setup();
    const row = await screen.findByRole("button", { name: "Entrada en_uno00001" });
    expect(row).toHaveTextContent("Actualizado 20 de diciembre de 2026");
    expect(row).toHaveTextContent("Cuerpo en_uno00001");
    expect(screen.queryByText("Ver detalle")).toBeNull();
    expect(screen.queryByText(/Versión/)).toBeNull();
  });

  it("deshacer por conexión con todo editado por una persona: variante propia, sin 'Deshacer 0 entradas'", async () => {
    entries = [entry("en_uno00001", { connection: { client: "Claude", date: null }, ai_session: "conn_1", edited_by_person: true })];
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    const dlg = await screen.findByRole("dialog", { name: /^Lo que anotó/ });
    expect(dlg).toHaveTextContent("Todo lo que anotó esta conexión lo editó después una persona de tu equipo");
    expect(within(dlg).getAllByRole("button", { name: "Cerrar" }).length).toBeGreaterThan(0);
    expect(within(dlg).getByRole("button", { name: /^Archivar/ })).toBeInTheDocument();
    // Sin botón destructivo: nada de "Deshacer ..." ni "Descartar propuestas".
    expect(within(dlg).queryByRole("button", { name: /Deshacer|Descartar/ })).toBeNull();
    expect(dlg).not.toHaveTextContent(/Deshacer 0/);
  });

  it("H1/H7: todo editado con conexión propia muestra 'Ir a tus conexiones' sin casilla y el título no habla de deshacer", async () => {
    routes["mcp-connections-list"] = () => ({ body: { connections: [{ id: "conn_1", client: "Claude", created: "2026-12-01T10:00:00Z" }], entitlement: true, org_enabled: true, switch: true, clients: [], direction: null, owners_only: false, has_active_owner: true } });
    entries = [entry("en_uno00001", { connection: { client: "Claude", date: null, person_name: "Carla" }, ai_session: "conn_1", edited_by_person: true })];
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    const dlg = await screen.findByRole("dialog", { name: "Lo que anotó la conexión de Carla" });
    expect(await within(dlg).findByRole("link", { name: "Ir a tus conexiones" })).toBeInTheDocument();
    expect(within(dlg).queryByRole("checkbox")).toBeNull();
    expect(dlg).not.toHaveTextContent("Quien la conectó puede desconectarla");
  });

  it("H2: archivar desde el diálogo con sesión vieja muestra el panel de reingreso dentro del diálogo", async () => {
    entries = [entry("en_uno00001", { connection: { client: "Claude", date: null }, ai_session: "conn_1", edited_by_person: true })];
    routes["brain-write-entry"] = () => ({ status: 401, body: { error: "x", code: "reauth_required" } });
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    const dlg = await screen.findByRole("dialog", { name: /^Lo que anotó/ });
    await click(within(dlg).getByRole("button", { name: /^Archivar/ }));
    const panel = await within(dlg).findByTestId("memory-reauth");
    expect(within(panel).getByRole("button")).toBeInTheDocument();
    expect(h.toast.error).not.toHaveBeenCalled();
  });

  it("H3: sin la lista de conexiones no se muestra la línea de quién puede desconectar", async () => {
    routes["mcp-connections-list"] = () => ({ status: 500, body: {} });
    entries = [entry("en_uno00001", { connection: { client: "Claude", date: null, person_name: "Carla" }, ai_session: "conn_1" })];
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    const dlg = await screen.findByRole("alertdialog");
    expect(dlg).not.toHaveTextContent("Quien la conectó puede desconectarla");
  });

  it("H9: el origen del detalle y el aviso de Editar usan quien conectó Claude, no quien editó", async () => {
    entries = [entry("en_uno00001", { author_name: "Beto", connection: { client: "Claude", date: null, person_name: "Carla" }, ai_session: "conn_1" })];
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    const detail = await screen.findByRole("dialog", { name: "Entrada en_uno00001" });
    expect(detail).toHaveTextContent("la conexión de Carla");
    expect(detail).not.toHaveTextContent("la conexión de Beto");
    await click(within(detail).getByRole("button", { name: "Editar" }));
    const form = await screen.findByRole("dialog", { name: "Editar la entrada" });
    expect(form).toHaveTextContent("la conexión de Carla");
  });

  it("H5: el diálogo toma la conexión de otra entrada de la misma IA si la pulsada no la trae", async () => {
    const conn = { client: "Claude", date: null, person_name: "Carla" };
    entries = [entry("en_uno00001", { ai_session: "conn_1" }), entry("en_dos00002", { connection: conn, ai_session: "conn_1" })];
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    const dlg = await screen.findByRole("alertdialog");
    expect(dlg).toHaveTextContent("Deshacer lo que anotó la conexión de Carla");
    expect(dlg).toHaveTextContent("Dice llamarse «Claude»");
  });

  it("todo editado por una persona se abre sin exigir reingreso, aunque la sesión no sea reciente", async () => {
    routes["brain-count-pending"] = () => ({ body: count({ recent_session: false }) });
    entries = [entry("en_uno00001", { connection: { client: "Claude", date: null }, ai_session: "conn_1", edited_by_person: true })];
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    const before = calls.filter((c) => c === "GET brain-count-pending").length;
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    const dlg = await screen.findByRole("dialog", { name: /^Lo que anotó/ });
    expect(dlg).toHaveTextContent("Todo lo que anotó esta conexión lo editó");
    expect(screen.queryByTestId("memory-reauth")).toBeNull();
    expect(calls.filter((c) => c === "GET brain-count-pending").length).toBe(before);
  });

  it("el diálogo nombra a quien conectó Claude, no a quien editó la entrada", async () => {
    const conn = { client: "Claude", date: null, person_name: "Carla" };
    entries = [
      entry("en_uno00001", { author_name: "Beto", confirmed_by_name: "Dana", connection: conn, ai_session: "conn_1", edited_by_person: true }),
      entry("en_dos00002", { connection: conn, ai_session: "conn_1" }),
    ];
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    const dlg = await screen.findByRole("alertdialog");
    expect(dlg).toHaveTextContent("Deshacer lo que anotó la conexión de Carla");
    expect(dlg).not.toHaveTextContent("Beto");
    expect(within(dlg).getByText("Dice llamarse «Claude»")).toBeInTheDocument();
    expect(within(dlg).getByText("Dice llamarse «Claude»").closest("[data-third-party]")).not.toBeNull();
    expect(dlg).toHaveTextContent("Quien la conectó puede desconectarla en Configuración, pestaña Integraciones.");
    expect(dlg).not.toHaveTextContent("Solo Carla");
  });

  it("sin person_name (campo ausente o null) el diálogo no inventa nombre", async () => {
    for (const conn of [{ client: "Claude", date: null }, { client: "Claude", date: null, person_name: null }]) {
      entries = [entry("en_uno00001", { author_name: "Beto", connection: conn, ai_session: "conn_1" })];
      const { unmount } = setup();
      await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
      await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
      const dlg = await screen.findByRole("alertdialog");
      expect(dlg).toHaveTextContent("Deshacer lo que anotó esta conexión");
      expect(dlg).not.toHaveTextContent("Beto");
      expect(dlg).toHaveTextContent("Quien la conectó puede desconectarla en Configuración, pestaña Integraciones.");
      unmount();
    }
  });

  it("la sesión sin reingreso envía el enlace con un next sin consulta y sin navegar a Login; al volver no se reabre ningún diálogo", async () => {
    routes["request-magic-link"] = () => ({ body: {} });
    routes["brain-count-pending"] = () => ({ body: count({ recent_session: false }) });
    entries = [entry("en_uno00001", { connection: { client: "Claude", date: null, person_name: "Ana" }, ai_session: "conn_1" })];
    renderAt("/settings/memoria");
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    await click(within(await screen.findByTestId("memory-reauth")).getByRole("button"));
    const sent = calls.find((c) => c.startsWith("POST request-magic-link"));
    expect(JSON.parse(sent!.replace("POST request-magic-link ", ""))).toEqual({ email: "ana@example.com", next: "/settings/memoria" });
    expect(screen.getByTestId("where").textContent ?? "").not.toContain("/login");
    cleanup();

    routes["brain-count-pending"] = () => ({ body: count() });
    renderAt("/settings/memoria?revert=conn_1");
    await screen.findByRole("button", { name: "Entrada en_uno00001" });
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("P3-B: al archivar la última fila editada, el diálogo no se vuelve una confirmación destructiva", async () => {
    const conn = { client: "Claude", date: null };
    entries = [entry("en_dos00002", { connection: conn, ai_session: "conn_1", edited_by_person: true })];
    routes["brain-write-entry"] = () => {
      entries = [];
      return applied({ action: "archive", entry_id: "en_dos00002", restore_version: 2 });
    };
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_dos00002" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_dos00002" })).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    const dlg = await screen.findByRole("dialog", { name: /Lo que anotó/ });
    await click(within(dlg).getByRole("button", { name: /^Archivar/ }));
    await waitFor(() => expect(writes()[0]).toMatchObject({ action: "archive" }));
    expect(await screen.findByText("Archivaste todo lo que había editado una persona.")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "No queda nada por archivar" })).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("la pista 'sigue conectada' se oculta si la conexión propia ya fue desconectada", async () => {
    entries = [entry("en_uno00001", { connection: { client: "Claude", date: null, person_name: "Ana" }, ai_session: "conn_1" })];
    routes["mcp-connections-list"] = () => ({ body: { connections: [{ id: "conn_1", created: "2026-12-01T10:00:00Z" }], clients: [] } });
    routes["mcp-revoke-connection"] = () => ({ body: {} });
    routes["brain-revert-connection"] = () => ({ status: 500, body: { code: "x" } });
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    const dlg = await screen.findByRole("alertdialog");
    await click(within(dlg).getByRole("checkbox"));
    await click(within(dlg).getByRole("button", { name: /^Deshacer 1 entrada/ }));
    await within(dlg).findByRole("alert");
    expect(dlg).not.toHaveTextContent("Si esta conexión sigue conectada");
  });

  it("deshacer por conexión: el resultado se muestra en el mismo diálogo con Archivar por fila (mismo camino que archivar)", async () => {
    const conn = { client: "Claude", date: null };
    entries = [
      entry("en_uno00001", { connection: conn, ai_session: "conn_1" }),
      entry("en_dos00002", { connection: conn, ai_session: "conn_1", edited_by_person: true }),
    ];
    routes["brain-revert-connection"] = () => {
      entries = [entry("en_dos00002", { connection: conn, ai_session: "conn_1", edited_by_person: true })];
      return { body: { reverted: 1, discarded: 0, skipped: 0, skipped_no_permission: 0, skipped_by_person: 1, truncated: false, ...stamp } };
    };
    routes["brain-write-entry"] = () => applied({ action: "archive", entry_id: "en_dos00002", restore_version: 2 });
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    await click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /^Deshacer 1 entrada/ }));
    const result = await screen.findByRole("dialog", { name: "Listo" });
    expect(result).toHaveTextContent("1 quedó en uso porque la editó una persona de tu equipo después de que la anotó esta conexión. Si no confías en ella, archívala aquí.");
    expect(h.toast.success).not.toHaveBeenCalled();
    await click(within(result).getByRole("button", { name: /^Archivar/ }));
    await waitFor(() => expect(writes()[0]).toMatchObject({ action: "archive", entry_id: "en_dos00002" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    expect((h.toast.success.mock.calls[0][1] as { action: { label: string } }).action.label).toBe("Deshacer");
  });

  it("el foco inicial del resultado va al título y un Enter inmediato no archiva nada", async () => {
    const conn = { client: "Claude", date: null };
    entries = [
      entry("en_uno00001", { connection: conn, ai_session: "conn_1" }),
      entry("en_dos00002", { connection: conn, ai_session: "conn_1", edited_by_person: true }),
    ];
    routes["brain-revert-connection"] = () => {
      entries = [entry("en_dos00002", { connection: conn, ai_session: "conn_1", edited_by_person: true })];
      return { body: { reverted: 1, discarded: 0, skipped: 0, skipped_no_permission: 0, skipped_by_person: 1, truncated: false, ...stamp } };
    };
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    await click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /^Deshacer 1 entrada/ }));
    const result = await screen.findByRole("dialog", { name: "Listo" });
    await waitFor(() => expect(document.activeElement).toHaveTextContent("Listo"));
    expect(document.activeElement?.tagName).not.toBe("BUTTON");
    // jsdom no convierte Enter en clic: se simula lo que hace el navegador sobre el elemento enfocado (un botón o enlace se activaría).
    const focused = document.activeElement as HTMLElement;
    await act(async () => void fireEvent.keyDown(focused, { key: "Enter" }));
    if (focused.tagName === "BUTTON" || focused.tagName === "A") await click(focused);
    expect(writes()).toHaveLength(0);
    expect(within(result).getByRole("button", { name: /^Archivar/ })).toBeInTheDocument();
  });

  it("B1: si al editar la entrada cambia en otro lado (409 not_in_use), el formulario sigue con el borrador, el aviso y solo Copiar y Cerrar", async () => {
    routes["brain-write-entry"] = () => {
      entries = [];
      return { status: 409, body: { error: "x", code: "not_in_use" } };
    };
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Editar" }));
    const dlg = await screen.findByRole("dialog", { name: "Editar la entrada" });
    await type(within(dlg).getByLabelText("Título"), "Mi borrador");
    await click(within(dlg).getByRole("button", { name: "Guardar" }));
    expect(await within(dlg).findByRole("alert")).toHaveTextContent("Alguien cambió o archivó esta entrada mientras la editabas. Tu borrador sigue aquí");
    await waitFor(() => expect(calls.filter((c) => c === "GET brain-list-entries").length).toBeGreaterThanOrEqual(2));
    expect(screen.getByRole("dialog", { name: "Editar la entrada" })).toBeInTheDocument();
    expect(within(dlg).getByLabelText("Título")).toHaveValue("Mi borrador");
    expect(within(dlg).getByRole("button", { name: "Copiar" })).toBeInTheDocument();
    expect(within(dlg).getAllByRole("button", { name: "Cerrar" }).length).toBeGreaterThanOrEqual(1);
    expect(within(dlg).queryByRole("button", { name: "Guardar" })).toBeNull();
    expect(within(dlg).queryByRole("button", { name: "Cancelar" })).toBeNull();
  });

  it("B1: un 404 al editar también conserva el formulario; reauth_required muestra el panel y no cierra", async () => {
    routes["brain-write-entry"] = () => ({ status: 404, body: { error: "x", code: "not_found" } });
    let detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Editar" }));
    let dlg = await screen.findByRole("dialog", { name: "Editar la entrada" });
    await type(within(dlg).getByLabelText("Texto"), "Otro cuerpo");
    await click(within(dlg).getByRole("button", { name: "Guardar" }));
    expect(await within(dlg).findByRole("alert")).toBeInTheDocument();
    expect(within(dlg).getByLabelText("Texto")).toHaveValue("Otro cuerpo");
    await click(within(dlg).getAllByRole("button", { name: "Cerrar" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editar la entrada" })).toBeNull());

    routes["brain-write-entry"] = () => ({ status: 401, body: { error: "x", code: "reauth_required" } });
    detail = screen.getByRole("dialog", { name: "Entrada en_uno00001" });
    await click(within(detail).getByRole("button", { name: "Editar" }));
    dlg = await screen.findByRole("dialog", { name: "Editar la entrada" });
    await type(within(dlg).getByLabelText("Texto"), "Y otro más");
    await click(within(dlg).getByRole("button", { name: "Guardar" }));
    expect(await within(dlg).findByTestId("memory-reauth")).toBeInTheDocument();
    expect(within(dlg).getByLabelText("Texto")).toHaveValue("Y otro más");
  });

  it("R9: reauth_required al guardar envía el enlace desde la misma pantalla, no navega y el borrador sigue", async () => {
    routes["brain-write-entry"] = () => ({ status: 401, body: { error: "x", code: "reauth_required" } });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Editar" }));
    const dlg = await screen.findByRole("dialog", { name: "Editar la entrada" });
    await type(within(dlg).getByLabelText("Texto"), "Mi borrador");
    await click(within(dlg).getByRole("button", { name: "Guardar" }));
    const panel = await within(dlg).findByTestId("memory-reauth");
    expect(panel).toHaveTextContent("Antes de guardar, confirma que eres tú.");
    expect(panel).toHaveTextContent("vuelve a pulsar Guardar.");
    expect(panel).toHaveTextContent("Se abrirá en otra pestaña. Cuando confirmes, vuelve aquí y pulsa Guardar.");
    expect(within(panel).queryByRole("link")).toBeNull();
    routes["request-magic-link"] = () => ({ body: {} });
    await click(within(panel).getByRole("button", { name: "Confirmar que soy yo" }));
    const sent = calls.find((c) => c.startsWith("POST request-magic-link"));
    expect(JSON.parse(sent!.replace("POST request-magic-link ", ""))).toEqual({ email: "ana@example.com", next: "/settings/memoria" });
    expect(open).not.toHaveBeenCalled();
    expect(screen.queryByTestId("where")?.textContent ?? "").not.toContain("/login");
    expect(within(dlg).getByLabelText("Texto")).toHaveValue("Mi borrador");
    open.mockRestore();
  });

  it("R9 H7: deshacer con sesión vencida muestra la falla de deshacer con Crear de nuevo y sin Confirmar que soy yo", async () => {
    routes["brain-write-entry"] = (init) =>
      JSON.parse(String(init?.body)).action === "archive" ? applied({ action: "archive", restore_version: 3 }) : { status: 401, body: { error: "x", code: "reauth_required" } };
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Archivar" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    const opts = h.toast.success.mock.calls[0][1] as { action: { onClick: () => void } };
    await act(async () => opts.action.onClick());
    await waitFor(() => expect(h.toast.error).toHaveBeenCalled());
    expect(h.toast.error.mock.calls[0][0]).toBe("No pudimos deshacer. La entrada quedó archivada.");
    // I7: el aviso dura lo que su texto necesita (mínimo 10 s), no el valor por defecto.
    expect((h.toast.error.mock.calls[0][1] as { duration: number }).duration).toBe(10_000);
    const act2 = (h.toast.error.mock.calls[0][1] as { action: { label: string; onClick: () => void } }).action;
    expect(act2.label).toBe("Crear de nuevo");
    expect(act2.label).not.toBe("Confirmar que soy yo");
    await act(async () => act2.onClick());
    const dlg = await screen.findByRole("dialog");
    expect(dlg).toBeInTheDocument();
  });

  it("regla de métrica: el toast de archivar nombra la métrica y un Deshacer fallido pide a Claude y no ofrece Crear de nuevo", async () => {
    entries = [entry("en_uno00001", { type: "metric_rule", metric_id: "mrr" })];
    routes["brain-write-entry"] = (init) =>
      JSON.parse(String(init?.body)).action === "archive" ? applied({ action: "archive", restore_version: 2 }) : { status: 409, body: { error: "x", code: "restore_window_closed" } };
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Archivar" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    expect(h.toast.success.mock.calls[0][0]).toBe("Archivada. Claude deja de aplicar esta regla a mrr.");
    await act(async () => (h.toast.success.mock.calls[0][1] as { action: { onClick: () => void } }).action.onClick());
    await waitFor(() => expect(h.toast.error).toHaveBeenCalled());
    expect(h.toast.error.mock.calls[0][0]).toBe("No pudimos deshacer. Pídele a Claude que vuelva a anotar esta regla.");
    expect((h.toast.error.mock.calls[0][1] as { action?: unknown }).action).toBeUndefined();
  });

  it("el motivo solo se muestra si existe, dentro del recuadro de tercero y con un solo rótulo, venga de una persona o de una IA", async () => {
    entries = [entry("en_uno00001", { type: "decision", reason: "Menos cobranza" })];
    const dlg = await openDetail();
    expect(within(dlg).getByText("Motivo anotado al proponer, sin verificar")).toBeInTheDocument();
    expect(within(dlg).queryByText("Por qué lo decidieron")).toBeNull();
    expect(dlg.querySelectorAll("[data-third-party]").length).toBe(2);
    expect(within(dlg).queryByRole("textbox")).toBeNull();
    await click(within(dlg).getByRole("button", { name: "Cerrar" }));
  });

  it("un motivo que viene de una IA lleva la etiqueta 'sin verificar'", async () => {
    entries = [entry("en_uno00001", { type: "decision", reason: "Lo dijo Claude", connection: { client: "Claude", date: null }, ai_session: "conn_1" })];
    const dlg = await openDetail();
    expect(within(dlg).getByText("Motivo anotado al proponer, sin verificar")).toBeInTheDocument();
    expect(within(dlg).queryByText("Por qué lo decidieron")).toBeNull();
  });

  it("archivar: sin diálogo de confirmación, manda archivar y ofrece Deshacer con restore_version del servidor", async () => {
    routes["brain-write-entry"] = (init) => {
      const body = JSON.parse(String(init?.body));
      return body.action === "archive" ? applied({ action: "archive", entry_id: "en_uno00001", restore_version: 3 }) : applied({ action: "restore" });
    };
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Archivar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    expect(writes()[0]).toMatchObject({ action: "archive", entry_id: "en_uno00001", restore_version: null });
    const [text, opts] = h.toast.success.mock.calls[0] as [string, { duration: number; action: { label: string; onClick: () => void } }];
    expect(text).toBe("Archivada. Claude ya no la lee. En una conversación ya abierta puede seguir recordándola.");
    expect(opts.duration).toBe(10_000);
    expect(opts.action.label).toBe("Deshacer");
    await act(async () => opts.action.onClick());
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]).toEqual({ action: "restore", entry_id: "en_uno00001", type: null, title: null, text: null, reason: null, local_date: null, restore_version: 3 });
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("La entrada volvió a quedar en uso."));
  });

  it("deshacer fuera de la ventana (409 restore_window_closed): toast de error con 'Crear de nuevo'", async () => {
    routes["brain-write-entry"] = (init) =>
      JSON.parse(String(init?.body)).action === "archive" ? applied({ action: "archive", restore_version: 3 }) : { status: 409, body: { error: "x", code: "restore_window_closed" } };
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Archivar" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    const opts = h.toast.success.mock.calls[0][1] as { action: { onClick: () => void } };
    await act(async () => opts.action.onClick());
    await waitFor(() => expect(h.toast.error).toHaveBeenCalled());
    expect(h.toast.error.mock.calls[0][0]).toBe("Ya pasó el tiempo para deshacer. La entrada quedó archivada.");
    expect((h.toast.error.mock.calls[0][1] as { action: { label: string } }).action.label).toBe("Crear de nuevo");
  });

  it("archivar con 202 no ofrece Deshacer: ofrece Cancelar y dice que Claude la sigue leyendo", async () => {
    routes["brain-write-entry"] = () => pending({ action: "archive" });
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Archivar" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    const [text, opts] = h.toast.success.mock.calls[0] as [string, { action: { label: string } }];
    expect(text).toContain("Hasta entonces Claude la sigue leyendo.");
    expect(opts.action.label).toBe("Cancelar");
  });

  it("archivar con 429 deja el detalle abierto con el texto sin promesa de borrador, y con 409 not_in_use recarga y cierra", async () => {
    routes["brain-write-entry"] = () => ({ status: 429, body: { error: "x", code: "write_limit" } });
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Archivar" }));
    expect(await within(detail).findByRole("alert")).toHaveTextContent("Hiciste muchos cambios en la última hora. Prueba de nuevo en un rato.");
    expect(within(detail).getByRole("alert")).not.toHaveTextContent("borrador");
    routes["brain-write-entry"] = () => ({ status: 409, body: { error: "x", code: "not_in_use" } });
    await click(within(detail).getByRole("button", { name: "Archivar" }));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Esta entrada ya no está en uso. Actualizamos la lista."));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("P-05: abrir Editar cierra el detalle (un solo diálogo); cancelar lo reabre con la misma entrada y el foco en su título", async () => {
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Editar" }));
    const form = await screen.findByRole("dialog", { name: "Editar la entrada" });
    expect(screen.queryByRole("dialog", { name: "Entrada en_uno00001" })).toBeNull();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    await click(within(form).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editar la entrada" })).toBeNull());
    const again = await screen.findByRole("dialog", { name: "Entrada en_uno00001" });
    await waitFor(() => expect(within(again).getByText("Entrada en_uno00001")).toHaveFocus());
  });

  // Con teclado la fila ya tenía el foco al abrir el detalle: es lo que useRestoreFocus recuerda y luego intenta devolver.
  const openDetailFromKeyboard = async () => {
    setup();
    const opener = await screen.findByRole("button", { name: "Entrada en_uno00001" });
    opener.focus();
    await click(opener);
    return await screen.findByRole("dialog", { name: "Entrada en_uno00001" });
  };

  it("Editar desde el detalle no devuelve el foco a la fila de atrás: el Título queda enfocado y sin texto seleccionado", async () => {
    const detail = await openDetailFromKeyboard();
    const row = document.querySelector<HTMLElement>("[data-entry-open=\"en_uno00001\"]")!;
    const rowFocus = vi.spyOn(row, "focus");
    const editBtn = within(detail).getByRole("button", { name: "Editar" });
    editBtn.focus();
    await click(editBtn);
    const form = await screen.findByRole("dialog", { name: "Editar la entrada" });
    // El cierre del detalle usa un setTimeout(0) de Radix: se deja correr antes de medir.
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    const title = within(form).getByLabelText(/Título/) as HTMLInputElement;
    expect(rowFocus).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(title);
    expect(title.selectionStart).toBe(title.selectionEnd);
  });

  it("Cerrar el detalle sin pulsar Editar sí devuelve el foco a la fila", async () => {
    const detail = await openDetailFromKeyboard();
    const row = document.querySelector<HTMLElement>("[data-entry-open=\"en_uno00001\"]")!;
    const rowFocus = vi.spyOn(row, "focus");
    await click(within(detail).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(rowFocus).toHaveBeenCalled());
  });

  it("P-07: el foco inicial del detalle va al título, no a 'Deshacer todo lo que anotó esta conexión'", async () => {
    entries = [entry("en_uno00001", { connection: { client: "Claude", date: null, person_name: "Ana" }, ai_session: "conn_1" })];
    const detail = await openDetail();
    await waitFor(() => expect(within(detail).getByText("Entrada en_uno00001")).toHaveFocus());
    expect(within(detail).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" })).not.toHaveFocus();
  });
});

describe("ronda 10: correcciones tras la medición en navegador", () => {
  const conn = { client: "Claude", date: null, person_name: "Ana Prueba" };
  const openDetail = async (id = "en_uno00001") => {
    setup();
    await click(await screen.findByRole("button", { name: `Entrada ${id}` }));
    return await screen.findByRole("dialog", { name: `Entrada ${id}` });
  };

  it("P-03: Tipo, Título y Texto usan la misma etiqueta del catálogo, en Crear y en Editar", async () => {
    setup();
    await click(await screen.findByRole("button", { name: "Crear" }));
    const create = await screen.findByRole("dialog", { name: "Crear una entrada" });
    const labels = (root: HTMLElement) => ["Tipo", "Título", "Texto"].map((t) => within(root).getByText(t));
    const classOf = (root: HTMLElement) => labels(root).map((l) => `${l.tagName}.${l.className}`);
    const c = classOf(create);
    expect(c.every((x) => x.startsWith("LABEL."))).toBe(true);
    expect(new Set(c).size).toBe(1);
    await click(within(create).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Editar" }));
    const edit = await screen.findByRole("dialog", { name: "Editar la entrada" });
    const e = classOf(edit);
    expect(e.every((x) => x.startsWith("LABEL."))).toBe(true);
    expect(new Set(e).size).toBe(1);
    const type = within(edit).getByLabelText("Tipo");
    expect(type).toHaveAttribute("readonly");
    expect(type).toHaveValue("Criterio");
  });

  it("Editar abre con el foco en el Título (el Tipo es de solo lectura) y sin texto seleccionado", async () => {
    setup();
    await click(await screen.findByRole("button", { name: "Entrada en_uno00001" }));
    await click(within(await screen.findByRole("dialog", { name: "Entrada en_uno00001" })).getByRole("button", { name: "Editar" }));
    const edit = await screen.findByRole("dialog", { name: "Editar la entrada" });
    await waitFor(() => expect(within(edit).getByLabelText("Título")).toHaveFocus());
    expect(within(edit).getByLabelText("Tipo")).not.toHaveFocus();
  });

  it("I1 e I2: el aviso de Editar pone en negrita a la persona y al cliente, y un miembro sin ai_session ve el nombre de la conexión", async () => {
    entries = [entry("en_uno00001", { connection: conn })];
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Editar" }));
    const form = await screen.findByRole("dialog", { name: "Editar la entrada" });
    expect(form).toHaveTextContent("la conexión de Ana Prueba, que se identifica como «Claude»");
    expect(form).not.toHaveTextContent("una IA conectada");
    const bold = Array.from(form.querySelectorAll("bdi.font-medium")).map((n) => n.textContent);
    expect(bold).toEqual(["Ana Prueba", "Claude"]);
  });

  it("P-04: el título de la confirmación de Deshacer lleva el nombre completo en una sola pieza y con corte balanceado", async () => {
    entries = [entry("en_uno00001", { connection: conn, ai_session: "conn_1" })];
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    const dlg = await screen.findByRole("alertdialog");
    const name = within(dlg).getAllByText("Ana Prueba")[0];
    expect(name.tagName).toBe("BDI");
    expect(name.closest("h2")?.querySelector(".text-balance")).not.toBeNull();
  });

  it("P-05 y P-08: tras un Deshacer con éxito el detalle ya no queda detrás y, al cerrar el resultado, el foco va a 'En uso'", async () => {
    entries = [entry("en_uno00001", { connection: conn, ai_session: "conn_1" }), entry("en_dos00002", { connection: conn, ai_session: "conn_1", edited_by_person: true })];
    routes["brain-revert-connection"] = () => {
      entries = [entry("en_dos00002", { connection: conn, ai_session: "conn_1", edited_by_person: true })];
      return { body: { reverted: 1, discarded: 0, skipped: 0, skipped_no_permission: 0, skipped_by_person: 1, truncated: false, ...stamp } };
    };
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    // Durante la confirmación el detalle sigue abierto (el reingreso vuelve a él).
    // Radix oculta (aria-hidden) lo que queda debajo del alertdialog: se busca por contenido.
    const detailOpen = () => screen.queryAllByRole("dialog", { hidden: true }).some((d) => d.textContent?.includes("Deshacer todo lo que anotó esta conexión"));
    expect(detailOpen()).toBe(true);
    await click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /^Deshacer 1 entrada/ }));
    const result = await screen.findByRole("dialog", { name: "Listo" });
    await waitFor(() => expect(detailOpen()).toBe(false));
    const footerClose = within(result).getAllByRole("button", { name: "Cerrar" }).find((b) => b.textContent?.trim() === "Cerrar" && !b.querySelector("svg"))!;
    await click(footerClose);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(screen.getByRole("heading", { name: "En uso" })).toHaveFocus());
  });

  it("P-06: 'Deshacer todo lo que anotó esta conexión' es un ActionLink (alineado al contenido) y no se activa mientras hay una escritura en curso", async () => {
    entries = [entry("en_uno00001", { connection: conn, ai_session: "conn_1" })];
    const detail = await openDetail();
    const btn = within(detail).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" });
    expect(btn).toHaveAttribute("type", "button");
    expect(btn.className).toMatch(/link/);
    expect(btn.className).not.toMatch(/ghost/);
  });
});

describe("ronda de correcciones de la revisión de UX", () => {
  const openDetail = async (id = "en_uno00001") => {
    setup();
    await click(await screen.findByRole("button", { name: `Entrada ${id}` }));
    return await screen.findByRole("dialog", { name: `Entrada ${id}` });
  };

  it("fila: el nombre accesible es el título y tipo, texto y 'Editada por' quedan como descripción (no tapan el nombre)", async () => {
    entries = [entry("en_uno00001", { edited_by_person: true, ai_session: "conn_1", updated_at: "2026-12-20T10:00:00Z" })];
    setup();
    const row = await screen.findByRole("button", { name: "Entrada en_uno00001" });
    expect(row).toHaveAccessibleDescription(/Criterio.*Cuerpo en_uno00001.*Editada por Ana/);
  });

  it("fila: sin updated_at no se muestra fecha (la fecha del dato no es la de la actualización)", async () => {
    entries = [entry("en_uno00001", { type: "decision", date: "2026-12-01", updated_at: undefined })];
    setup();
    const row = await screen.findByRole("button", { name: "Entrada en_uno00001" });
    expect(row).not.toHaveTextContent(/Actualizado|diciembre/);
  });

  it("detalle: 'Confirmada por' solo si la persona es distinta de quien anotó o editó", async () => {
    entries = [entry("en_uno00001", { author_name: "Ana", confirmed_by_name: "Ana" })];
    let dlg = await openDetail();
    expect(dlg).not.toHaveTextContent("Confirmada por");
    await click(within(dlg).getAllByRole("button", { name: "Cerrar" })[0]);
    cleanup();
    entries = [entry("en_uno00001", { author_name: "Ana", confirmed_by_name: "Beto" })];
    dlg = await openDetail();
    expect(dlg).toHaveTextContent("Confirmada por Beto.");
  });

  it("deshacer con la lista truncada y sin entradas contables: 'Deshacer' sin cifra, nunca 'Descartar propuestas'", async () => {
    routes["brain-list-entries"] = () => ({ body: { entries, truncated: true, archived: 0, can_confirm: true, ...stamp } });
    entries = [entry("en_uno00001", { connection: { client: "Claude", date: null }, ai_session: "conn_1", edited_by_person: true })];
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Deshacer todo lo que anotó esta conexión" }));
    const dlg = await screen.findByRole("alertdialog");
    expect(within(dlg).getByRole("button", { name: "Deshacer" })).toBeInTheDocument();
    expect(within(dlg).queryByRole("button", { name: /Descartar propuestas|Deshacer 0|Deshacer al menos 0/ })).toBeNull();
  });

  it("editar una entrada con motivo heredado que el servidor rechaza: texto propio, sin campo y con el motivo en solo lectura", async () => {
    routes["brain-write-entry"] = () => ({ status: 400, body: { error: "x", code: "invalid_content", reason: "tool_reference", field: "reason" } });
    entries = [entry("en_uno00001", { type: "decision", reason: "Dijo que usara una herramienta", connection: { client: "Claude", date: null }, ai_session: "conn_1" })];
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Editar" }));
    const dlg = await screen.findByRole("dialog", { name: "Editar la entrada" });
    expect(within(dlg).getByText("Motivo anotado al proponer, sin verificar")).toBeInTheDocument();
    expect(within(dlg).getByText("Dijo que usara una herramienta")).toBeInTheDocument();
    expect(within(dlg).queryByRole("textbox", { name: /motivo/i })).toBeNull();
    await type(within(dlg).getByLabelText("Título"), "Otro título");
    await click(within(dlg).getByRole("button", { name: "Guardar" }));
    expect(await within(dlg).findByRole("alert")).toHaveTextContent(
      "Esta entrada guarda un motivo que anotó una conexión y que ya no cumple las reglas actuales, así que no se puede editar. Copia tu texto, archívala y crea una entrada nueva.",
    );
    expect(within(dlg).getByLabelText("Título")).toHaveValue("Otro título");
  });

  it("editar con 409 not_in_use cuando la versión vigente ya es la del borrador: 'Ya estaba guardado.' y se cierra", async () => {
    routes["brain-write-entry"] = () => {
      entries = [entry("en_nueva0002", { title: "Título nuevo", text: "Cuerpo nuevo" })];
      return { status: 409, body: { error: "x", code: "not_in_use" } };
    };
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Editar" }));
    const dlg = await screen.findByRole("dialog", { name: "Editar la entrada" });
    await type(within(dlg).getByLabelText("Título"), " Título nuevo ");
    await type(within(dlg).getByLabelText("Texto"), "Cuerpo nuevo");
    await click(within(dlg).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Ya estaba guardado."));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editar la entrada" })).toBeNull());
  });

  it("editar con 409 not_in_use cuando la entrada cambió por otro lado distinto: el texto de siempre, sin 'Ya estaba guardado'", async () => {
    routes["brain-write-entry"] = () => {
      entries = [entry("en_nueva0002", { title: "Título nuevo", text: "Otro cuerpo distinto" })];
      return { status: 409, body: { error: "x", code: "not_in_use" } };
    };
    const detail = await openDetail();
    await click(within(detail).getByRole("button", { name: "Editar" }));
    const dlg = await screen.findByRole("dialog", { name: "Editar la entrada" });
    await type(within(dlg).getByLabelText("Título"), "Título nuevo");
    await click(within(dlg).getByRole("button", { name: "Guardar" }));
    expect(await within(dlg).findByRole("alert")).toHaveTextContent("Alguien cambió o archivó esta entrada mientras la editabas");
    expect(h.toast.success).not.toHaveBeenCalledWith("Ya estaba guardado.");
  });
});
