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
  post = () => json({ ok: true });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, method, body });
    if (method === "POST") return post(body, url);
    if (url.includes("get-plan")) return json({ fund_plan: { plan: null, plan_valid_until: null, state: "active", connection_cap: 5, connected_count: 1, reserved_invites_count: 0, occupied: 1, available: 4, can_manage: true, invitations_enabled: true } });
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
    const select = await screen.findByLabelText("Batch de Acme");
    await waitFor(() => expect(within(select).getByRole("option", { name: "Q1 2026" })).toBeInTheDocument());
    fireEvent.change(select, { target: { value: "a1" } });
    await waitFor(() => expect(posts().find((c) => c.body?.action === "set_connection_cohort")?.body).toEqual({ action: "set_connection_cohort", company_id: "c1", cohort_id: "a1" }));
    expect(toast.success).toHaveBeenCalledWith("Batch actualizado.");
  });

  it("el miembro la ve sin poder editarla y se avisa si la cambió la startup", async () => {
    cohorts = [{ id: "a1", name: "Q1 2026", archived: false }];
    connections = [conn({ fund_cohort: { id: "a1", name: "Q1 2026", archived: false, changed_by: { role: "startup_owner", at: "2026-11-03T10:00:00Z" } } })];
    asFund(false);
    renderIt();
    const cell = await screen.findByTestId("cohort-c1");
    expect(cell).toHaveTextContent("Q1 2026");
    expect(within(cell).queryByRole("combobox")).toBeNull();
    expect(within(cell).getByText("Cambiado por la startup")).toBeInTheDocument();
  });

  it("sin batches creados, el dueño ve 'Sin asignar' y puede crear uno desde la fila o administrarlos desde la cabecera", async () => {
    connections = [conn({ fund_cohort: null })];
    asFund(true);
    renderIt();
    const cell = await screen.findByTestId("cohort-c1");
    expect(within(cell).queryByRole("combobox")).toBeNull();
    expect(cell).toHaveTextContent("Sin asignar");
    expect(within(cell).getByRole("button", { name: "Crear batch" })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Administrar batches" }));
    expect(await screen.findByLabelText("Batch nuevo")).toBeInTheDocument();
  });

  it("el miembro sin batch asignado lee 'Sin asignar' y ya no hay 'Lote y año'", async () => {
    connections = [conn({ fund_cohort: null, batch: "2026-A", year: 2026 })];
    asFund(false);
    renderIt();
    expect(await screen.findByTestId("cohort-c1")).toHaveTextContent("Sin asignar");
    expect(screen.queryByText(/Lote y año|2026-A/)).toBeNull();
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
    const filter = await screen.findByRole("combobox", { name: "Filtrar por batch del fondo" });
    expect(filter).toHaveClass("control-h");
    const choose = (name: string) => {
      fireEvent.keyDown(screen.getByRole("combobox", { name: "Filtrar por batch del fondo" }), { key: "Enter" });
      fireEvent.click(screen.getByRole("option", { name }));
    };
    choose("Q1");
    expect(screen.getByRole("link", { name: "Acme" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Beta" })).toBeNull();
    choose("Sin batch");
    expect(screen.getByRole("link", { name: "Beta" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Acme" })).toBeNull();
  });
});

describe("Conexiones: administrar cohortes", () => {
  it("crea una cohorte y muestra el conflicto de nombre repetido con un mensaje claro", async () => {
    cohorts = [{ id: "a1", name: "Q1", archived: false }];
    asFund(true);
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Administrar batches" }));
    const input = await screen.findByLabelText("Batch nuevo");
    post = () => json({ error: "x", code: "cohort_name_taken" }, 409);
    fireEvent.change(input, { target: { value: "q1" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear batch" }));
    expect(await screen.findByText("Ya existe un batch con ese nombre. Elige otro.")).toBeInTheDocument();
    post = () => json({ id: "b2", name: "Q2", archived: false }, 201);
    fireEvent.change(input, { target: { value: "Q2" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear batch" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Batch creado."));
    expect(posts().at(-1)?.body).toEqual({ action: "create_cohort", name: "Q2" });
  });

  it("eliminar una cohorte en uso muestra la causa y la salida (archivar)", async () => {
    cohorts = [{ id: "a1", name: "Q1", archived: false }];
    asFund(true);
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Administrar batches" }));
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar el batch Q1" }));
    post = () => json({ error: "x", code: "cohort_in_use" }, 409);
    fireEvent.click(await screen.findByRole("button", { name: "Eliminar batch" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Este batch está en uso. Archívalo en lugar de eliminarlo."));
  });

  it("el miembro ve la lista sin acciones de escritura", async () => {
    cohorts = [{ id: "a1", name: "Q1", archived: true }];
    asFund(false);
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "Ver batches" }));
    expect(await screen.findByText("Archivado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Renombrar/ })).toBeNull();
    expect(screen.queryByLabelText("Batch nuevo")).toBeNull();
  });
});

describe("Conexiones: invitar con batch", () => {
  it("elige un batch y lo manda en la invitación; también crea uno en línea", async () => {
    cohorts = [{ id: "a1", name: "Q1", archived: false }, { id: "a9", name: "Vieja", archived: true }];
    connections = [conn({ fund_cohort: null })];
    asFund(true);
    renderIt();
    fireEvent.click((await screen.findAllByRole("button", { name: "Invitar startups" }))[0]);
    const picker = await screen.findByLabelText("Batch (opcional)");
    await waitFor(() => expect(within(picker).getByRole("option", { name: "Q1" })).toBeInTheDocument());
    expect(within(picker).queryByRole("option", { name: "Vieja" })).toBeNull(); // solo las activas
    fireEvent.change(picker, { target: { value: "a1" } });
    fireEvent.change(screen.getByLabelText("Correos"), { target: { value: "n@s.com" } });
    post = () => json({ results: [{ email: "n@s.com", status: "sent" }] });
    fireEvent.click(screen.getByRole("button", { name: "Enviar invitación" }));
    await waitFor(() => expect(posts().find((c) => c.body?.action === "create")?.body).toEqual({ action: "create", emails: ["n@s.com"], cohort_id: "a1" }));
  });

  it("'Crear batch' en línea crea y deja seleccionado el nuevo", async () => {
    connections = [conn({ fund_cohort: null })];
    asFund(true);
    renderIt();
    fireEvent.click((await screen.findAllByRole("button", { name: "Invitar startups" }))[0]);
    const picker = await screen.findByLabelText("Batch (opcional)");
    fireEvent.change(picker, { target: { value: "__create__" } });
    post = () => json({ id: "n1", name: "Nueva", archived: false }, 201);
    cohorts = [{ id: "n1", name: "Nueva", archived: false }];
    fireEvent.change(screen.getByLabelText("Nombre del batch nuevo"), { target: { value: "Nueva" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear batch" }));
    await waitFor(() => expect((screen.getByLabelText("Batch (opcional)") as HTMLSelectElement).value).toBe("n1"));
  });
});

describe("Conexiones: sin enlace reutilizable del fondo", () => {
  it("no ofrece crear enlaces ni pide la lista de enlaces; la invitación por correo sigue", async () => {
    asFund(true);
    renderIt();
    expect((await screen.findAllByRole("button", { name: "Invitar startups" })).length).toBeGreaterThan(0);
    expect(screen.queryByText("Enlaces para startups")).toBeNull();
    expect(screen.queryByRole("button", { name: "Crear enlace" })).toBeNull();
    expect(calls.some((c) => c.url.includes("entity=links"))).toBe(false);
  });
});

describe("Conexiones: batch en la vista de la startup (solo lectura)", () => {
  const startupConn = (over: Record<string, unknown> = {}) =>
    conn({ connection_id: "c1_f1", direction: "sent", counterpart_id: "f1", counterpart_name: "Fondo Norte", counterpart_type: "fund", my_cohort: { id: "a1", name: "Q1" }, cohort_options: [{ id: "a1", name: "Q1" }, { id: "a2", name: "Q2" }], ...over });

  it.each([true, false])("dueño=%s: lee el batch sin poder cambiarlo", async (isOwner) => {
    connections = [startupConn()];
    asStartup(isOwner);
    renderIt();
    const cell = await screen.findByTestId("cohort-f1");
    expect(cell).toHaveTextContent("Batch: Q1");
    expect(within(cell).queryByRole("combobox")).toBeNull();
    expect(within(cell).queryByRole("button")).toBeNull();
    expect(posts()).toEqual([]);
  });

  it("sin batch asignado y sin opciones, la línea dice 'Sin asignar'", async () => {
    connections = [startupConn({ my_cohort: null, cohort_options: [] })];
    asStartup(true);
    renderIt();
    expect(await screen.findByTestId("cohort-f1")).toHaveTextContent("Batch: Sin asignar");
  });
});
