import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminPlansPage from "@/pages/AdminPlansPage";
import { buildCreateLinkPayload, buildPublicLinkPayload, buildSignupSettingsPayload, emptyLinkForm } from "@/lib/adminSignup";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const nav = vi.hoisted(() => ({ redirectToLogin: vi.fn() }));
vi.mock("@/lib/navigation", async (orig) => ({ ...(await orig<typeof import("@/lib/navigation")>()), redirectToLogin: nav.redirectToLogin }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "a" }, loading: false, isAdmin: true, role: "admin" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
type Call = { url: string; method: string; body: Record<string, unknown> | null };
let calls: Call[];
let post: (body: Record<string, unknown>) => Response;
let links: Record<string, unknown>[];
let signup: Record<string, unknown>;

const link = (over: Record<string, unknown> = {}) => ({
  link_id: "a".repeat(64), kind: "startup", class: "generic", label: "Demo", status: "active", uses: 0, max_uses: 10, expires_at: "2027-01-10T00:00:00Z", plan_grant: null,
  bound_to_email: false, email_hint: null, send_count: 0, created_by_role: "admin", attention: null, redeemed_by: [], ...over,
});

// D205: la página tiene 4 pestañas y getByRole no ve las inactivas: cada test abre la pestaña de su bloque (?block=<id>).
const renderPage = (bloque?: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[bloque ? `/admin/plans?block=${bloque}` : "/admin/plans"]}>
        <Routes>
          <Route path="/admin/plans" element={<AdminPlansPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
const wrap = renderPage;
const posts = () => calls.filter((c) => c.method === "POST");
const typeReason = (t = "Motivo de prueba suficiente") => fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: t } });

beforeEach(() => {
  vi.clearAllMocks();
  calls = [];
  links = [];
  post = () => json({ ok: true });
  signup = {
    signup: { startup: { open: false, daily_cap: 5, configured: false, registered_today: 3 }, fund: { open: true, daily_cap: 5, configured: true, registered_today: 1 } },
    turnstile: { site_key: "0x4AAA", verified: false, verified_at: null }, plan_link_redemptions_today: 2,
    new_funds: [{ fund_id: "f9", name: "Fondo Nuevo", signup_origin: "self", created_at: "2026-11-20T10:00:00Z", missing_plan: true }],
    new_companies: [{ company_id: "n1", name: "<b>Nueva</b>", signup_origin: "self", created_at: "2026-11-21T10:00:00Z" }],
    people_without_organization: [{ email: "p@x.com", kind: "fund", via: "public_link", created_at: "2026-11-22T10:00:00Z" }],
    links_summary: {},
  };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push({ url, method, body });
    if (method === "POST") return post(body as Record<string, unknown>);
    const entity = new URL(url, "http://x").searchParams.get("entity") ?? "";
    if (entity === "funds")
      return json({ funds: [{ fund_id: "f1", name: "Fondo Norte", is_active: true, missing_plan: false, fund_plan: { connection_cap: 10, connected_count: 3, reserved_invites_count: 0, occupied: 3, available: 7, plan_valid_until: null, seat_quota: 5, seats_assigned_count: 2, seats_free: 3 } }, { fund_id: "f9", name: "Fondo Nuevo", is_active: true, missing_plan: true, fund_plan: null }], next_cursor: null });
    if (entity === "signup") return json(signup);
    if (entity === "signup_links") return json({ links, next_cursor: null });
    if (entity === "seat_settings") return json({ seat_settings: { min_months: 3, configured: true } });
    if (entity === "pilot") return json({ pilot: { max_fund_connection_cap_total: 20, configured: true, current_total: 12 } });
    if (entity === "ai_global") return json({ ai_global: { enforce: false, monthly_cap_usd_cents: null, usd_per_credit_micro: null, configured: false, effective: false } });
    if (entity === "definitions") return json({ definitions: { basic: { display_name: "Basic", features: [], configured: true, ai_credits_monthly: 0 }, premium: { display_name: "Premium", features: [], configured: true, ai_credits_monthly: 5 } } });
    return json({});
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  delete (window as { turnstile?: unknown }).turnstile;
});

describe("/admin/plans: contadores y alcance tras liberar Basic", () => {
  it("muestra contadores recortados y no tiene prueba, solo lectura ni startups sin fuente de plan", async () => {
    const { container } = wrap();
    expect(await screen.findByTestId("stat-startups")).toHaveTextContent("3 de 5");
    expect(screen.getByTestId("stat-fund-signups")).toHaveTextContent("1 de 5");
    expect(screen.getByTestId("stat-turnstile")).toHaveTextContent("Sin verificar");
    await waitFor(() => expect(screen.getByTestId("stat-funds")).toHaveTextContent("1"));
    expect(screen.getByTestId("stat-seats")).toHaveTextContent("2");
    expect(screen.getByText("Startups con Premium pagado por fondos")).toBeInTheDocument();
    expect(screen.queryByText("Conexiones activas")).toBeNull();
    expect(container.textContent).not.toMatch(/trial|prueba de|solo lectura|enforce|sin fuente de plan|gratis|sin costo/i);
    expect(screen.queryByText(/Techo de usos/)).toBeNull();
  });

  it("lista personas sin organización, fondos nuevos sin plan y startups nuevas como texto", async () => {
    const { container } = wrap();
    expect(await screen.findByText("p@x.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cargar el plan de Fondo Nuevo" })).toBeInTheDocument();
    expect(screen.getByText("<b>Nueva</b>")).toBeInTheDocument();
    expect(container.querySelector("b")).toBeNull();
  });
});

describe("/admin/plans: registro por tipo", () => {
  it("propone 50 y 5 como tope diario, con la ayuda, y manda solo lo que cambia", async () => {
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: "Editar el registro de startups" }));
    expect((screen.getByLabelText("Tope diario") as HTMLInputElement).value).toBe("50");
    expect(screen.getByText(/Cubre varias startups que se sumen el mismo día. El canje de invitaciones y de enlaces del fondo no cuenta/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Días de prueba|trial/i)).toBeNull();
    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "open" } });
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body).toEqual({ action: "set_signup_settings", kind: "startup", daily_cap: 50, open: true, reason: "Motivo de prueba suficiente" });
  });

  it("si el servidor rechaza abrir, muestra la causa", async () => {
    post = () => json({ error: "x", code: "turnstile_not_verified" }, 409);
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: "Editar el registro de startups" }));
    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "open" } });
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("verificar Turnstile");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("el payload no envía trial_days ni read_only_mode", () => {
    const p = buildSignupSettingsPayload("startup", { open: "open", dailyCap: "20" }, { open: false, daily_cap: 5, configured: true, registered_today: 0 }, "motivo largo ok");
    expect(p).toEqual({ action: "set_signup_settings", kind: "startup", reason: "motivo largo ok", daily_cap: 20, open: true });
    expect(buildSignupSettingsPayload("fund", { open: "closed", dailyCap: "5" }, { open: false, daily_cap: 5, configured: true, registered_today: 0 }, "x")).toHaveProperty("error");
  });
});

describe("/admin/plans: Turnstile", () => {
  it("muestra el secreto solo por nombre y guarda la clave del sitio con motivo", async () => {
    wrap();
    const values = await screen.findByTestId("turnstile-values");
    expect(values).toHaveTextContent("TURNSTILE_SECRET_KEY");
    fireEvent.click(screen.getByRole("button", { name: "Cambiar la clave del sitio de Turnstile" }));
    fireEvent.change(screen.getByLabelText("Clave del sitio"), { target: { value: "0x4BBB" } });
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Guardar clave" }));
    await waitFor(() => expect(posts()[0].body).toEqual({ action: "set_turnstile", site_key: "0x4BBB", reason: "Motivo de prueba suficiente" }));
  });

  it("verificar ahora: resuelve el widget con la acción admin_verify y manda el token", async () => {
    const render_ = vi.fn((_el: HTMLElement, opts: Record<string, unknown>) => {
      (window as { __cb?: (t: string) => void }).__cb = opts.callback as (t: string) => void;
      return "w1";
    });
    (window as { turnstile?: unknown }).turnstile = { render: render_, reset: vi.fn(), remove: vi.fn() };
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: "Verificar ahora" }));
    await waitFor(() => expect(render_).toHaveBeenCalled());
    expect(render_.mock.calls[0][1]).toMatchObject({ sitekey: "0x4AAA", action: "admin_verify" });
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Verificar" }));
    expect(await screen.findByText("Resuelve primero el widget de verificación.")).toBeInTheDocument();
    act(() => (window as unknown as { __cb: (t: string) => void }).__cb("tok-1"));
    fireEvent.click(screen.getByRole("button", { name: "Verificar" }));
    await waitFor(() => expect(posts()[0].body).toEqual({ action: "verify_turnstile", token: "tok-1", reason: "Motivo de prueba suficiente" }));
  });
});

describe("/admin/plans: enlaces del admin", () => {
  it("lista sin token con estado, usos, plan y quién lo canjeó", async () => {
    links = [link({ class: "grant", plan_grant: { plan: "premium", duration_months: 12 }, status: "consumed", uses: 1, max_uses: 1, redeemed_by: [{ email: "x@y.com", company_id: "c1", fund_id: null, consumed: true }] })];
    const { container } = wrap();
    const row = (await screen.findByText("Demo")).closest("tr")!;
    expect(row).toHaveTextContent("Canjeado");
    expect(row).toHaveTextContent("Plan: Premium, 12 meses");
    expect(row).toHaveTextContent("x@y.com");
    expect(container.innerHTML).not.toMatch(/#k=/);
  });

  it("crea un enlace de startup con plan, muestra la URL una sola vez y la copia", async () => {
    post = () => json({ link: { url: "https://platform.cloudvalley.vc/r#k=SECRETO", link_id: "z" } }, 201);
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: "Crear enlace" }));
    fireEvent.click(screen.getByLabelText("Con plan acordado"));
    fireEvent.change(screen.getByLabelText("Referencia del pago"), { target: { value: "Transferencia 123" } });
    typeReason();
    fireEvent.click(screen.getAllByRole("button", { name: "Crear enlace" }).at(-1)!);
    const url = (await screen.findByLabelText("Enlace")) as HTMLInputElement;
    expect(url.value).toContain("#k=SECRETO");
    expect(posts()[0].body).toEqual({
      action: "create_signup_link", kind: "startup", ttl_days: 7, max_uses: 1, reason: "Motivo de prueba suficiente",
      plan_grant: { reason: "Transferencia 123", duration_months: 12, plan: "basic" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Copiar enlace" }));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith("https://platform.cloudvalley.vc/r#k=SECRETO"));
    fireEvent.click(screen.getAllByRole("button", { name: "Cerrar" })[0] /* el del pie: la X de Radix también se llama Cerrar y va después */);
    await waitFor(() => expect(screen.queryByDisplayValue(/SECRETO/)).toBeNull());
  });

  it("409 pilot_cap_exceeded al crear el enlace muestra el texto del servidor y el enlace al límite", async () => {
    post = () => json({ error: "La suma de topes pasaría a 30 y el límite total es 20.", code: "pilot_cap_exceeded" }, 409);
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: "Crear enlace" }));
    fireEvent.click(screen.getByLabelText("Con plan acordado"));
    fireEvent.change(screen.getByLabelText("Referencia del pago"), { target: { value: "Transferencia 123" } });
    typeReason();
    fireEvent.click(screen.getAllByRole("button", { name: "Crear enlace" }).at(-1)!);
    expect(await screen.findByRole("alert")).toHaveTextContent("el límite total es 20");
    const limit = screen.getByRole("link", { name: "Abrir el límite (pestaña nueva)" });
    expect(limit).toHaveAttribute("href", "/admin/plans?block=seats");
    expect(limit).toHaveAttribute("target", "_blank");
    expect(screen.queryByLabelText("Enlace")).toBeNull();
  });

  it("con envío por correo no hay URL y se avisa si el correo no salió", async () => {
    post = () => json({ link: { sent: false, delivery: "failed_to_send" } }, 201);
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: "Crear enlace" }));
    fireEvent.change(screen.getByLabelText(/Correo de la persona/), { target: { value: "p@x.com" } });
    fireEvent.click(screen.getByLabelText("Enviar por correo"));
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Crear y enviar" }));
    expect(await screen.findByText("Enlace creado, pero el correo no salió")).toBeInTheDocument();
    expect(posts()[0].body).toMatchObject({ email: "p@x.com", send_email: true });
    expect(screen.queryByLabelText("Enlace")).toBeNull();
  });

  it("reenviar pide el correo atado y explica el límite de espera", async () => {
    links = [link({ class: "grant", bound_to_email: true, email_hint: "p***@x.com", send_count: 1, plan_grant: { plan: "basic", duration_months: 3 } })];
    post = () => json({ error: "x", code: "resend_limit" }, 409);
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: "Reenviar el enlace Demo" }));
    fireEvent.change(screen.getByLabelText("Correo"), { target: { value: "p@x.com" } });
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Reenviar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("menos de un minuto");
    expect(posts()[0].body).toMatchObject({ action: "resend_signup_link", email: "p@x.com" });
  });

  it("revoca con motivo", async () => {
    links = [link()];
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: "Revocar el enlace Demo" }));
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Revocar enlace" }));
    await waitFor(() => expect(posts()[0].body).toEqual({ action: "revoke_signup_link", link_id: "a".repeat(64), reason: "Motivo de prueba suficiente" }));
  });

  it("estado vacío y validaciones del formulario", () => {
    expect(buildCreateLinkPayload({ ...emptyLinkForm("fund"), withPlan: true, ttlDays: "7", maxUses: "1", paymentRef: "ref", connectionCap: "101" }, "motivo largo ok")).toHaveProperty("error");
    expect(buildCreateLinkPayload({ ...emptyLinkForm("fund"), withPlan: true, ttlDays: "7", maxUses: "1", paymentRef: "ref", connectionCap: "10", seatQuota: "11" }, "motivo largo ok")).toHaveProperty("error");
    expect(buildCreateLinkPayload({ ...emptyLinkForm("fund"), withPlan: true, ttlDays: "7", maxUses: "1", paymentRef: "ref", connectionCap: "10", seatQuota: "2" }, "motivo largo ok")).toMatchObject({
      plan_grant: { connection_cap: 10, seat_quota: 2, duration_months: 12, reason: "ref" },
    });
    expect(buildCreateLinkPayload({ ...emptyLinkForm(), withPlan: true, ttlDays: "15", maxUses: "1", paymentRef: "ref" }, "motivo largo ok")).toHaveProperty("error");
    expect(buildCreateLinkPayload({ ...emptyLinkForm(), sendEmail: true }, "motivo largo ok")).toHaveProperty("error");
  });
});

describe("/admin/plans: enlace público de registro", () => {
  it("sin enlace activo muestra el vacío con 'Crear enlace público' y los frenos", async () => {
    wrap();
    const panel = await screen.findByTestId("public-link-startup");
    expect(await within(panel).findByText("No hay un enlace público activo.")).toBeInTheDocument();
    expect(panel).toHaveTextContent("Frenos: registro cerrado, tope diario 5 y Turnstile sin verificar");
  });

  it("crea el público (sin plan, correo ni usos) y muestra la URL una sola vez", async () => {
    post = () => json({ link: { url: "https://platform.cloudvalley.vc/r#k=PUB" } }, 201);
    wrap();
    const panel = await screen.findByTestId("public-link-fund");
    fireEvent.click(await within(panel).findByRole("button", { name: "Crear enlace público" }));
    typeReason();
    fireEvent.click(screen.getAllByRole("button", { name: "Crear enlace público" }).at(-1)!);
    expect(((await screen.findByLabelText("Enlace")) as HTMLInputElement).value).toBe("https://platform.cloudvalley.vc/r#k=PUB");
    expect(posts()[0].body).toEqual({ action: "create_signup_link", kind: "fund", ttl_days: 365, reason: "Motivo de prueba suficiente" });
    expect(screen.getByText("Publica este enlace en el botón de la landing.")).toBeInTheDocument();
  });

  it("rota con UNA sola llamada atómica (rotate: true), muestra la URL una vez y avisa que se actualice la landing", async () => {
    links = [link({ public: true, label: "Landing", uses: 42, link_id: "b".repeat(64) })];
    post = () => json({ link: { url: "https://platform.cloudvalley.vc/r#k=NUEVO" } }, 201);
    wrap();
    const panel = await screen.findByTestId("public-link-startup");
    expect(await within(panel).findByText(/42 usos acumulados/)).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "Rotar el enlace público de startups" }));
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Rotar enlace" }));
    expect(((await screen.findByLabelText("Enlace")) as HTMLInputElement).value).toContain("#k=NUEVO");
    expect(posts()).toHaveLength(1);
    expect(posts()[0].body).toEqual({ action: "create_signup_link", kind: "startup", ttl_days: 365, reason: "Motivo de prueba suficiente", rotate: true });
    expect(screen.getByText(/Actualiza el botón de la landing con el enlace nuevo/, { selector: "[role=status]" })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Cerrar" })[0] /* el del pie: la X de Radix también se llama Cerrar y va después */);
    await waitFor(() => expect(screen.queryByDisplayValue(/NUEVO/)).toBeNull());
  });

  it("si la rotación falla no muestra URL ni el aviso de éxito, y no hace ninguna otra llamada", async () => {
    links = [link({ public: true, link_id: "b".repeat(64) })];
    post = () => json({ error: "x", code: "temporarily_unavailable" }, 503);
    wrap();
    const panel = await screen.findByTestId("public-link-startup");
    fireEvent.click(await within(panel).findByRole("button", { name: "Rotar el enlace público de startups" }));
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Rotar enlace" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByLabelText("Enlace")).toBeNull();
    expect(screen.queryByText(/El anterior ya no sirve/, { selector: "[role=status]" })).toBeNull();
    expect(posts()).toHaveLength(1);
    // el enlace actual sigue en la lista, y se puede reintentar
    expect(within(panel).getByText(/usos? acumulados?/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rotar enlace" })).toBeEnabled();
  });

  it("crear cuando ya hay uno activo explica la causa; una sesión vencida lleva a /login", async () => {
    post = () => json({ error: "x", code: "public_link_exists" }, 409);
    wrap();
    const panel = await screen.findByTestId("public-link-startup");
    fireEvent.click(await within(panel).findByRole("button", { name: "Crear enlace público" }));
    typeReason();
    fireEvent.click(screen.getAllByRole("button", { name: "Crear enlace público" }).at(-1)!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Ya hay un enlace público activo");
    post = () => json({ error: "No autenticado" }, 401);
    fireEvent.click(screen.getAllByRole("button", { name: "Crear enlace público" }).at(-1)!);
    await waitFor(() => expect(nav.redirectToLogin).toHaveBeenCalled());
  });

  it("el formulario genérico no crea un enlace público por accidente (sin plan ni correo)", () => {
    expect(buildCreateLinkPayload({ ...emptyLinkForm(), withPlan: false, email: "" }, "motivo largo ok")).toHaveProperty("error");
    expect(buildCreateLinkPayload({ ...emptyLinkForm(), withPlan: false, email: "a@b.co" }, "motivo largo ok")).toMatchObject({ email: "a@b.co" });
    expect(buildPublicLinkPayload("fund", "30", "x", true)).toEqual({ action: "create_signup_link", kind: "fund", ttl_days: 30, reason: "x", rotate: true });
    expect(buildPublicLinkPayload("fund", "366", "x")).toHaveProperty("error");
  });
});

describe("/admin/plans: interruptores de Turnstile", () => {
  const flagSwitch = (name: string) => screen.findByRole("switch", { name });

  it("sin verificación vigente no se puede encender y lo explica; apagar siempre se puede", async () => {
    signup = { ...signup, turnstile: { site_key: "0x4AAA", verified: false, verified_at: null, login_enabled: true, accept_invite_enabled: false } };
    wrap();
    expect(await flagSwitch("Verificación al aceptar invitaciones")).toBeDisabled();
    expect(screen.getByTestId("turnstile-flags")).toHaveTextContent("primero verifica Turnstile con la clave vigente");
    expect(await flagSwitch("Verificación en el login")).toBeEnabled();
  });

  it("encender el login advierte, pide motivo y manda set_turnstile_flags", async () => {
    signup = { ...signup, turnstile: { site_key: "0x4AAA", verified: true, verified_at: "2026-11-20T10:00:00Z", login_enabled: false, accept_invite_enabled: false } };
    wrap();
    fireEvent.click(await flagSwitch("Verificación en el login"));
    expect(await screen.findByText(/frontend con el widget ya está desplegado/)).toBeInTheDocument();
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Encender" }));
    await waitFor(() => expect(posts()[0].body).toEqual({ action: "set_turnstile_flags", login_enabled: true, reason: "Motivo de prueba suficiente" }));
  });

  it("un 409 turnstile_not_verified se explica y no declara éxito", async () => {
    signup = { ...signup, turnstile: { site_key: "0x4AAA", verified: true, verified_at: "2026-11-20T10:00:00Z", login_enabled: false, accept_invite_enabled: false } };
    post = () => json({ error: "x", code: "turnstile_not_verified" }, 409);
    wrap();
    fireEvent.click(await flagSwitch("Verificación al aceptar invitaciones"));
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Encender" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Para activar Turnstile hay que verificarlo antes con la clave vigente.");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("apagar manda solo ese campo", async () => {
    signup = { ...signup, turnstile: { site_key: "0x4AAA", verified: true, verified_at: "2026-11-20T10:00:00Z", login_enabled: true, accept_invite_enabled: true } };
    wrap();
    fireEvent.click(await flagSwitch("Verificación al aceptar invitaciones"));
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Apagar" }));
    await waitFor(() => expect(posts()[0].body).toEqual({ action: "set_turnstile_flags", accept_invite_enabled: false, reason: "Motivo de prueba suficiente" }));
  });
});

describe("/admin/plans: textos legales", () => {
  it("guarda modo y versiones con motivo y exige confirmar el texto en obligatorio", async () => {
    const base = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (u, init) =>
      String(u).includes("entity=legal")
        ? json({ legal: { mode: "required", terms: { version: "1.0", url: "https://www.cloudvalley.vc/t" }, privacy: { version: "1.0", url: "https://www.cloudvalley.vc/p" }, dpa: { version: "1.0", url: "https://www.cloudvalley.vc/d" }, configured: true } })
        : base(u, init),
    );
    wrap("legal");
    fireEvent.click(await screen.findByRole("button", { name: "Editar los textos legales" }));
    fireEvent.change(screen.getByLabelText("Versión de Términos y condiciones"), { target: { value: "1.1" } });
    typeReason();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Confirma que el texto publicado es el de CloudValley.");
    expect(posts()).toHaveLength(0);
    fireEvent.click(screen.getByRole("checkbox", { name: /^Confirmo que el texto publicado es el de\s+CloudValley\s*\.$/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body).toMatchObject({ action: "set_legal_settings", mode: "required", confirm_published_text: true, terms: { version: "1.1", url: "https://www.cloudvalley.vc/t" }, reason: "Motivo de prueba suficiente" });
  });

  it("muestra los conteos de aceptación cuando el servidor los envía", async () => {
    const base = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (u, init) =>
      String(u).includes("entity=legal")
        ? json({ legal: { mode: "required", terms: { version: "1.0" }, privacy: { version: "1.0" }, dpa: null, counts: { accounts: 12, truncated: false, terms: { version: "1.0", accepted: 9, pending: 3, by_version: { "1.0": 9 } }, dpa: null } } })
        : base(u, init),
    );
    wrap("legal");
    const counts = await screen.findByTestId("legal-counts");
    expect(counts).toHaveTextContent("Cuentas activas: 12");
    expect(counts).toHaveTextContent("9 aceptaron la versión 1.0, 3 pendientes");
    expect(counts).not.toHaveTextContent("Acuerdo de tratamiento");
  });

  it("un backend sin textos legales no rompe la pantalla", async () => {
    wrap("legal");
    expect(await screen.findByText("El servidor todavía no ofrece los textos legales.")).toBeInTheDocument();
  });
});
