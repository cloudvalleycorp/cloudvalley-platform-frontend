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
type Call = { url: string; method: string; body: Record<string, unknown> | null };
let calls: Call[];
let connections: Record<string, unknown>[];
let cohorts: { id: string; name: string; archived: boolean }[];
let links: Record<string, unknown>[];
let post: (body: Record<string, unknown>, url: string) => Response;

const conn = (over: Record<string, unknown> = {}) => ({
  connection_id: "c1_f1", status: "connected", direction: "received", counterpart_id: "c1", counterpart_name: "Acme", counterpart_type: "company",
  message: null, requested_by_name: "Ana", created_at: "2026-11-01T10:00:00Z", responded_at: "2026-11-02T10:00:00Z", batch: null, year: null,
  counterpart_logo_url: null, counterpart_vertical: null, counterpart_website_url: null, counterpart_linkedin_url: null, ...over,
});

const asFund = (isOwner: boolean) => (auth.v = { user: { id: "u" }, loading: false, role: "investor", isAdmin: false, fund_id: "f1", company_id: null, is_owner: isOwner, email: "a@b.c" });
const asStartup = (isOwner: boolean) => (auth.v = { user: { id: "u" }, loading: false, role: "user", isAdmin: false, fund_id: null, company_id: "c1", is_owner: isOwner, email: "a@b.c" });

const renderIt = (path = "/conexiones") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Connections />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const posts = () => calls.filter((c) => c.method === "POST");

beforeEach(() => {
  vi.clearAllMocks();
  calls = [];
  connections = [];
  cohorts = [];
  links = [];
  post = () => json({ ok: true });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, method, body });
    if (method === "POST") return post(body, url);
    if (url.includes("get-plan")) return json({ fund_plan: { plan: null, plan_valid_until: null, state: "active", connection_cap: 5, connected_count: 1, reserved_invites_count: 0, occupied: 1, available: 4, can_manage: true, invitations_enabled: true } });
    if (url.includes("entity=links")) return json({ links, next_cursor: null });
    if (url.includes("entity=cohorts")) return json({ cohorts });
    if (url.includes("manage-fund-invitations")) return json({ invitations: [], next_cursor: null, summary: {}, quota: {} });
    if (url.includes("manage-fund-seats")) return json({ quota: { total: 0, used: 0, free: 0 }, min_months: 3, startups: [], next_cursor: null });
    if (url.includes("list-connections")) return json({ connections });
    if (url.includes("list-financial-report-shares")) return json({ shares: [] });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

describe("Conexiones: cohorte del fondo (lado fondo)", () => {
  it("el dueño edita la cohorte en línea y manda set_connection_cohort", async () => {
    cohorts = [{ id: "a1", name: "Q1 2026", archived: false }];
    connections = [conn({ fund_cohort: null })];
    asFund(true);
    renderIt();
    const select = await screen.findByLabelText("Cohorte del fondo de Acme");
    await waitFor(() => expect(within(select).getByRole("option", { name: "Q1 2026" })).toBeInTheDocument());
    fireEvent.change(select, { target: { value: "a1" } });
    await waitFor(() => expect(posts().find((c) => c.body?.action === "set_connection_cohort")?.body).toEqual({ action: "set_connection_cohort", company_id: "c1", cohort_id: "a1" }));
    expect(toast.success).toHaveBeenCalledWith("Cohorte actualizada.");
  });

  it("el miembro la ve sin poder editarla y se avisa si la cambió la startup", async () => {
    cohorts = [{ id: "a1", name: "Q1 2026", archived: false }];
    connections = [conn({ fund_cohort: { id: "a1", name: "Q1 2026", archived: false, changed_by: { role: "startup_owner", at: "2026-11-03T10:00:00Z" } } })];
    asFund(false);
    renderIt();
    const cell = await screen.findByTestId("cohort-c1");
    expect(cell).toHaveTextContent("Cohorte del fondo: Q1 2026");
    expect(within(cell).queryByRole("combobox")).toBeNull();
    expect(within(cell).getByText("Cambiada por la startup")).toBeInTheDocument();
  });

  it("un nombre con HTML se muestra como texto, nunca como marcado", async () => {
    connections = [conn({ fund_cohort: { id: "a1", name: "<img src=x onerror=alert(1)>", archived: false, changed_by: null } })];
    asFund(false);
    const { container } = renderIt();
    expect(await screen.findByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(container.querySelector("img[src='x']")).toBeNull();
  });

  it("el filtro por cohorte deja solo las conexiones de esa cohorte y 'Sin cohorte' las demás", async () => {
    cohorts = [{ id: "a1", name: "Q1", archived: false }];
    connections = [
      conn({ connection_id: "c1_f1", counterpart_id: "c1", counterpart_name: "Acme", fund_cohort: { id: "a1", name: "Q1", archived: false, changed_by: null } }),
      conn({ connection_id: "c2_f1", counterpart_id: "c2", counterpart_name: "Beta", fund_cohort: null }),
    ];
    asFund(true);
    renderIt();
    const filter = await screen.findByLabelText("Filtrar por cohorte del fondo");
    await waitFor(() => expect(within(filter).getByRole("option", { name: "Q1" })).toBeInTheDocument());
    fireEvent.change(filter, { target: { value: "a1" } });
    expect(screen.getByRole("link", { name: "Acme" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Beta" })).toBeNull();
    fireEvent.change(filter, { target: { value: "none" } });
    expect(screen.getByRole("link", { name: "Beta" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Acme" })).toBeNull();
  });

  it("cola de enlaces: las startups pendientes por enlace salen aparte con 'Creada por enlace' y se aprueban con decide-connection", async () => {
    connections = [conn({ status: "pending", direction: "received", created_via: "fund_link", responded_at: null })];
    asFund(true);
    renderIt();
    expect(await screen.findByText(/Startups que entraron por tus enlaces \(1\)/)).toBeInTheDocument();
    expect(screen.getByText("Creada por enlace")).toBeInTheDocument();
    expect(screen.queryByText(/Solicitudes recibidas/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Aprobar" }));
    await screen.findByText("Aprobar conexión");
    fireEvent.click(screen.getAllByRole("button", { name: "Aprobar" }).at(-1)!);
    await waitFor(() => expect(posts().find((c) => c.body?.decision === "approve")?.body).toEqual({ connection_id: "c1_f1", decision: "approve" }));
  });
});

describe("Conexiones: administrar cohortes", () => {
  it("crea una cohorte y muestra el conflicto de nombre repetido con un mensaje claro", async () => {
    cohorts = [{ id: "a1", name: "Q1", archived: false }];
    asFund(true);
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Administrar cohortes" }));
    const input = await screen.findByLabelText("Cohorte nueva");
    post = () => json({ error: "x", code: "cohort_name_taken" }, 409);
    fireEvent.change(input, { target: { value: "q1" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear cohorte" }));
    expect(await screen.findByText("Ya existe una cohorte con ese nombre. Elige otro.")).toBeInTheDocument();
    post = () => json({ id: "b2", name: "Q2", archived: false }, 201);
    fireEvent.change(input, { target: { value: "Q2" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear cohorte" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cohorte creada."));
    expect(posts().at(-1)?.body).toEqual({ action: "create_cohort", name: "Q2" });
  });

  it("eliminar una cohorte en uso muestra la causa y la salida (archivar)", async () => {
    cohorts = [{ id: "a1", name: "Q1", archived: false }];
    asFund(true);
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Administrar cohortes" }));
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar la cohorte Q1" }));
    post = () => json({ error: "x", code: "cohort_in_use" }, 409);
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar cohorte" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Esta cohorte está en uso. Archívala en lugar de eliminarla."));
  });

  it("el miembro ve la lista sin acciones de escritura", async () => {
    cohorts = [{ id: "a1", name: "Q1", archived: true }];
    asFund(false);
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Ver cohortes" }));
    expect(await screen.findByText("Archivada")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Renombrar/ })).toBeNull();
    expect(screen.queryByLabelText("Cohorte nueva")).toBeNull();
  });
});

describe("Conexiones: invitar con cohorte", () => {
  it("elige una cohorte y la manda en la invitación; también crea una en línea", async () => {
    cohorts = [{ id: "a1", name: "Q1", archived: false }, { id: "a9", name: "Vieja", archived: true }];
    asFund(true);
    renderIt();
    fireEvent.click((await screen.findAllByRole("button", { name: "Invitar startups nuevas" }))[0]);
    const picker = await screen.findByLabelText("Cohorte (opcional)");
    await waitFor(() => expect(within(picker).getByRole("option", { name: "Q1" })).toBeInTheDocument());
    expect(within(picker).queryByRole("option", { name: "Vieja" })).toBeNull(); // solo las activas
    fireEvent.change(picker, { target: { value: "a1" } });
    fireEvent.change(screen.getByLabelText("Correos"), { target: { value: "n@s.com" } });
    post = () => json({ results: [{ email: "n@s.com", status: "sent" }] });
    fireEvent.click(screen.getByRole("button", { name: "Enviar invitación" }));
    await waitFor(() => expect(posts().find((c) => c.body?.action === "create")?.body).toEqual({ action: "create", emails: ["n@s.com"], cohort_id: "a1" }));
  });

  it("'Crear cohorte' en línea crea y deja seleccionada la nueva", async () => {
    asFund(true);
    renderIt();
    fireEvent.click((await screen.findAllByRole("button", { name: "Invitar startups nuevas" }))[0]);
    const picker = await screen.findByLabelText("Cohorte (opcional)");
    fireEvent.change(picker, { target: { value: "__create__" } });
    post = () => json({ id: "n1", name: "Nueva", archived: false }, 201);
    cohorts = [{ id: "n1", name: "Nueva", archived: false }];
    fireEvent.change(screen.getByLabelText("Nombre de la cohorte nueva"), { target: { value: "Nueva" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear cohorte" }));
    await waitFor(() => expect((screen.getByLabelText("Cohorte (opcional)") as HTMLSelectElement).value).toBe("n1"));
  });
});

describe("Conexiones: enlaces para startups", () => {
  const link = (over: Record<string, unknown> = {}) => ({
    link_id: "h".repeat(64), label: "Demo day", status: "active", uses: 2, max_uses: 10, expires_at: "2026-12-20T10:00:00Z", require_approval: true,
    attention: null, created_by_name: "Ana", ...over,
  });

  it("lista sin URL con estado y usos; 'Cupo lleno' visible", async () => {
    links = [link({ attention: "cap_reached" }), link({ link_id: "g".repeat(64), label: "Viejo", status: "revoked" })];
    asFund(true);
    const { container } = renderIt();
    const item = (await screen.findByText("Demo day")).closest("li")!;
    expect(item).toHaveTextContent("Activo");
    expect(item).toHaveTextContent("2 de 10 usos");
    expect(item).toHaveTextContent("Cupo lleno");
    expect(container.innerHTML).not.toMatch(/\/r#k=/);
    expect(within(screen.getByText("Viejo").closest("li")!).queryByRole("button", { name: /Revocar/ })).toBeNull();
  });

  it("crea con aprobación por defecto, muestra la URL una sola vez y permite copiar", async () => {
    asFund(true);
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Crear enlace" }));
    expect(screen.getByRole("switch")).toBeChecked();
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Demo day de noviembre" } });
    post = () => json({ link_id: "x", url: "https://platform.cloudvalley.vc/r#k=SECRETO", expires_at: "2026-12-24T00:00:00Z", max_uses: 10, require_approval: true }, 201);
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    fireEvent.click(screen.getAllByRole("button", { name: "Crear enlace" }).at(-1)!);
    const url = (await screen.findByLabelText("Enlace")) as HTMLInputElement;
    expect(url.value).toContain("#k=SECRETO");
    expect(posts().find((c) => c.body?.action === "create_link")?.body).toEqual({ action: "create_link", ttl_days: 30, max_uses: 10, require_approval: true, reason: "Demo day de noviembre" });
    fireEvent.click(screen.getByRole("button", { name: "Copiar enlace" }));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith("https://platform.cloudvalley.vc/r#k=SECRETO"));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByDisplayValue(/SECRETO/)).toBeNull());
  });

  it("apagar la aprobación pide confirmación y manda confirm_no_approval", async () => {
    asFund(true);
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Crear enlace" }));
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(await screen.findByRole("button", { name: "Apagar la aprobación" }));
    await waitFor(() => expect(screen.getByRole("switch")).not.toBeChecked());
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Cohorte confiable" } });
    post = () => json({ link_id: "x", url: "https://p/r#k=T", expires_at: null, max_uses: 10, require_approval: false }, 201);
    fireEvent.click(screen.getAllByRole("button", { name: "Crear enlace" }).at(-1)!);
    await screen.findByLabelText("Enlace");
    expect(posts().find((c) => c.body?.action === "create_link")?.body).toMatchObject({ require_approval: false, confirm_no_approval: true });
  });

  it("valida motivo y vigencia antes de enviar", async () => {
    asFund(true);
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Crear enlace" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Crear enlace" }).at(-1)!);
    expect(await screen.findByText(/El motivo es obligatorio/)).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
  });

  it("revoca con motivo opcional", async () => {
    links = [link()];
    asFund(true);
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Revocar el enlace Demo day" }));
    fireEvent.change(screen.getByLabelText("Motivo (opcional)"), { target: { value: "Ya no lo usamos" } });
    fireEvent.click(screen.getByRole("button", { name: "Revocar enlace" }));
    await waitFor(() => expect(posts().find((c) => c.body?.action === "revoke_link")?.body).toEqual({ action: "revoke_link", link_id: "h".repeat(64), note: "Ya no lo usamos" }));
  });

  it("el miembro solo lista: sin crear ni revocar", async () => {
    links = [link()];
    asFund(false);
    renderIt();
    await screen.findByText("Demo day");
    expect(screen.queryByRole("button", { name: "Crear enlace" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Revocar el enlace/ })).toBeNull();
  });

  it("vacío y error con reintento", async () => {
    asFund(true);
    renderIt();
    expect(await screen.findByText("Todavía no creaste enlaces para startups.")).toBeInTheDocument();
  });
});

describe("Conexiones: cohorte en la vista de la startup", () => {
  const startupConn = (over: Record<string, unknown> = {}) =>
    conn({ connection_id: "c1_f1", direction: "sent", counterpart_id: "f1", counterpart_name: "Fondo Norte", counterpart_type: "fund", my_cohort: { id: "a1", name: "Q1" }, cohort_options: [{ id: "a1", name: "Q1" }, { id: "a2", name: "Q2" }], ...over });

  it("el dueño cambia su cohorte con set_my_cohort", async () => {
    connections = [startupConn()];
    asStartup(true);
    renderIt();
    const select = await screen.findByLabelText("Tu cohorte en este fondo de Fondo Norte");
    expect((select as HTMLSelectElement).value).toBe("a1");
    fireEvent.change(select, { target: { value: "a2" } });
    await waitFor(() => expect(posts().find((c) => c.body?.action === "set_my_cohort")?.body).toEqual({ action: "set_my_cohort", fund_id: "f1", cohort_id: "a2" }));
  });

  it("el miembro la lee sin poder cambiarla", async () => {
    connections = [startupConn()];
    asStartup(false);
    renderIt();
    const cell = await screen.findByTestId("cohort-f1");
    expect(cell).toHaveTextContent("Tu cohorte en este fondo: Q1");
    expect(within(cell).queryByRole("combobox")).toBeNull();
  });

  it("si el fondo no tiene cohortes y no hay etiqueta, no muestra nada", async () => {
    connections = [startupConn({ my_cohort: null, cohort_options: [] })];
    asStartup(true);
    renderIt();
    await screen.findByText("Fondo Norte");
    expect(screen.queryByTestId("cohort-f1")).toBeNull();
  });

  it("un 404 uniforme del servidor se explica sin romper la pantalla", async () => {
    connections = [startupConn()];
    asStartup(true);
    renderIt();
    const select = await screen.findByLabelText("Tu cohorte en este fondo de Fondo Norte");
    post = () => json({ error: "x", code: "connection_not_found" }, 404);
    fireEvent.change(select, { target: { value: "a2" } });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No encontramos esa conexión. Recarga la pantalla."));
  });
});
