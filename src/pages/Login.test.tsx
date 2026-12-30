import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Login from "@/pages/Login";
import { lastWidget, resetTs, ts } from "@/test/turnstileMock";

vi.mock("@/contexts/AuthContext", () => ({
  REQUEST_MAGIC_LINK_URL: "https://api.test/request-magic-link",
  useAuth: () => ({ user: null, loading: false }),
}));

vi.mock("@/lib/turnstile", async () => (await import("@/test/turnstileMock")).turnstileModule);

beforeEach(() => {
  resetTs();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
});
afterEach(() => vi.restoreAllMocks());

const type = (v: string) => fireEvent.change(screen.getByLabelText("Correo"), { target: { value: v } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Enviar enlace de acceso" }));

describe("Login: un fallo de envío no promete un enlace (AUD-025)", () => {
  it("fetch rechazado: muestra el error y no el aviso de enviado ni la espera", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    render(<MemoryRouter><Login /></MemoryRouter>);
    type("ana@example.test");
    submit();
    expect(await screen.findByText("No pudimos enviar el enlace. Revisa tu conexión y prueba de nuevo.")).toBeInTheDocument();
    expect(screen.queryByText(/Si tu correo está habilitado/)).toBeNull();
    expect(screen.queryByText(/Espera \d+s/)).toBeNull();
  });

  it("502 del servidor: mismo error, sin aviso de enviado", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("{}", { status: 502 }));
    render(<MemoryRouter><Login /></MemoryRouter>);
    type("ana@example.test");
    submit();
    expect(await screen.findByText("No pudimos enviar el enlace. Revisa tu conexión y prueba de nuevo.")).toBeInTheDocument();
    expect(screen.queryByText(/Si tu correo está habilitado/)).toBeNull();
  });
});

describe("Login: formato de email (A-12)", () => {
  it.each(["hola", "hola@", "hola@dominio", "a b@c.com"])("%j: avisa el formato y no envía nada", (v) => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    type(v);
    submit();
    expect(screen.getByRole("alert")).toHaveTextContent("Revisa el correo: tiene que ser algo como nombre@empresa.com.");
    expect(screen.getByLabelText("Correo")).toHaveAttribute("aria-invalid", "true");
    expect(posts()).toHaveLength(0);
  });

  it("un email válido se envía sin espacios y pasa al aviso de enlace", async () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    type("  ana@empresa.com ");
    submit();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(String((posts()[0][1] as RequestInit).body))).toEqual({ email: "ana@empresa.com" });
    expect(await screen.findByText(/Si tu correo está habilitado/)).toBeInTheDocument();
  });

  it("al corregir el valor desaparece el aviso", () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    type("hola");
    submit();
    type("hola@x.com");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ofrece un contacto y explica un código de invitación inválido sin revelar cuentas", () => {
    render(<MemoryRouter initialEntries={["/login?error=invite_code_invalid"]}><Login /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "Contacto" }).getAttribute("href")).toMatch(/^mailto:team@cloudvalley\.vc/);
    expect(screen.getByText(/El código de invitación no es válido/)).toBeInTheDocument();
  });

  it("tras enviar, ofrece escribir al equipo si no llega nada", async () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    type("ana@empresa.com");
    submit();
    expect(await screen.findByText(/Si aún no tienes cuenta o no recibes el enlace,/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "escríbenos" }).getAttribute("href")).toMatch(/^mailto:team@cloudvalley\.vc/);
  });
});

describe("Login: errores de los enlaces de registro", () => {
  it.each([
    ["signup_full", "Hoy se alcanzó el máximo de registros. Vuelve a intentarlo mañana."],
    ["link_unavailable", "Este enlace no está disponible."],
    ["startup_name_taken", "Ya existe una startup con ese nombre."],
  ])("?error=%s muestra un aviso uniforme", (code, text) => {
    render(<MemoryRouter initialEntries={[`/login?error=${code}`]}><Login /></MemoryRouter>);
    expect(screen.getByRole("alert")).toHaveTextContent(text);
  });
});

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const posts = () => vi.mocked(fetch).mock.calls.filter(([, i]) => (i as RequestInit | undefined)?.method === "POST");
const sentBodies = () => posts().map(([, i]) => JSON.parse(String((i as RequestInit).body)));
const sendButton = () => screen.getByRole("button", { name: "Enviar enlace de acceso" });
const CONFIG_ON = { login_required: true, accept_invite_required: false, site_key: "0x4site" };

/** GET público de configuración + cola de respuestas del POST (la última se repite). */
function server(config: unknown | null, postReplies: Response[] = [reply(200, {})]) {
  const queue = [...postReplies];
  vi.mocked(fetch).mockImplementation(async (_url, init) => {
    if ((init as RequestInit | undefined)?.method === "POST") return queue.length > 1 ? queue.shift()! : queue[0].clone();
    return config === null ? reply(503, { code: "temporarily_unavailable" }) : reply(200, config);
  });
}

describe("Login: Turnstile solo cuando el servidor lo exige (D117)", () => {
  it("con el interruptor apagado no hay widget, no se carga el script y el envío no lleva token", async () => {
    server({ login_required: false, accept_invite_required: false, site_key: null });
    render(<MemoryRouter><Login /></MemoryRouter>);
    type("ana@empresa.com");
    submit();
    expect(await screen.findByText(/Si tu correo está habilitado/)).toBeInTheDocument();
    expect(ts.opts).toHaveLength(0);
    expect(screen.queryByTestId("turnstile-widget")).toBeNull();
    expect(sentBodies()).toEqual([{ email: "ana@empresa.com" }]);
  });

  it("si la consulta de configuración cae, el login no se bloquea", async () => {
    server(null);
    render(<MemoryRouter><Login /></MemoryRouter>);
    type("ana@empresa.com");
    submit();
    expect(await screen.findByText(/Si tu correo está habilitado/)).toBeInTheDocument();
    expect(ts.opts).toHaveLength(0);
  });

  it("login_required: muestra el widget (acción login) de entrada, espera el token y lo envía como turnstile_token", async () => {
    server(CONFIG_ON);
    render(<MemoryRouter><Login /></MemoryRouter>);
    const w = await lastWidget();
    expect(w.sitekey).toBe("0x4site");
    expect(w.action).toBe("login");
    type("ana@empresa.com");
    expect(sendButton()).toBeDisabled();
    act(() => w.callback("tok-1"));
    await waitFor(() => expect(sendButton()).toBeEnabled());
    submit();
    expect(await screen.findByText(/Si tu correo está habilitado/)).toBeInTheDocument();
    expect(sentBodies()).toEqual([{ email: "ana@empresa.com", turnstile_token: "tok-1" }]);
  });

  it("solo accept_invite_required: el login no muestra widget", async () => {
    server({ login_required: false, accept_invite_required: true, site_key: "0x4site" });
    render(<MemoryRouter><Login /></MemoryRouter>);
    type("ana@empresa.com");
    submit();
    expect(await screen.findByText(/Si tu correo está habilitado/)).toBeInTheDocument();
    expect(ts.opts).toHaveLength(0);
  });

  it("captcha_failed: avisa, descarta el token y pide un widget nuevo", async () => {
    server(CONFIG_ON, [reply(400, { code: "captcha_failed" })]);
    render(<MemoryRouter><Login /></MemoryRouter>);
    const w = await lastWidget();
    type("ana@empresa.com");
    act(() => w.callback("tok-malo"));
    await waitFor(() => expect(sendButton()).toBeEnabled());
    submit();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No pudimos verificar que eres una persona. Vuelve a intentarlo."));
    await lastWidget(2);
    expect(screen.queryByText(/Si tu correo está habilitado/)).toBeNull();
    expect(sendButton()).toBeDisabled();
  });

  it("captcha_failed sin haber conocido la clave (consulta caída al abrir): vuelve a consultar y muestra el widget", async () => {
    let gets = 0;
    vi.mocked(fetch).mockImplementation(async (_url, init) => {
      if ((init as RequestInit | undefined)?.method === "POST") return reply(400, { code: "captcha_failed" });
      if (String(_url).endsWith("/legal")) return reply(200, { mode: "off" });
      return ++gets === 1 ? reply(503, { code: "temporarily_unavailable" }) : reply(200, CONFIG_ON);
    });
    render(<MemoryRouter><Login /></MemoryRouter>);
    type("ana@empresa.com");
    await waitFor(() => expect(gets).toBe(1));
    submit();
    const w = await lastWidget();
    expect(w.action).toBe("login");
    expect(screen.getByRole("alert")).toHaveTextContent("Confirma que eres una persona para continuar.");
    expect(screen.queryByText(/Si tu correo está habilitado/)).toBeNull();
  });

  it("caída de Cloudflare (503 verification_unavailable): mensaje claro y sin enlace enviado", async () => {
    server(CONFIG_ON, [reply(503, { code: "verification_unavailable" })]);
    render(<MemoryRouter><Login /></MemoryRouter>);
    const w = await lastWidget();
    type("ana@empresa.com");
    act(() => w.callback("tok"));
    await waitFor(() => expect(sendButton()).toBeEnabled());
    submit();
    expect(await screen.findByText("No pudimos verificar que eres una persona. Prueba de nuevo en unos minutos")).toBeInTheDocument();
    expect(screen.queryByText(/Si tu correo está habilitado/)).toBeNull();
  });

  it("si el widget no carga muestra el fallo y permite reintentar", async () => {
    server(CONFIG_ON);
    ts.fail = true;
    render(<MemoryRouter><Login /></MemoryRouter>);
    expect(await screen.findByText(/No pudimos cargar la verificación/)).toBeInTheDocument();
    ts.fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar verificación" }));
    expect((await lastWidget()).action).toBe("login");
    await waitFor(() => expect(screen.queryByText(/No pudimos cargar la verificación/)).toBeNull());
  });

  it("un 400 que no es del desafío (email inválido en el servidor) sigue el flujo de siempre", async () => {
    server({ login_required: false, accept_invite_required: false, site_key: null }, [reply(400, { error: "Email inválido" })]);
    render(<MemoryRouter><Login /></MemoryRouter>);
    type("ana@empresa.com");
    submit();
    expect(await screen.findByText(/Si tu correo está habilitado/)).toBeInTheDocument();
    expect(ts.opts).toHaveLength(0);
  });
});

describe("Login: destino (?next=)", () => {
  it("envía next validado en el cuerpo del POST", async () => {
    render(<MemoryRouter initialEntries={["/login?next=%2Fdata-room%3Fdoc%3Dd1"]}><Login /></MemoryRouter>);
    type("ana@empresa.com");
    submit();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(String((posts()[0][1] as RequestInit).body))).toEqual({ email: "ana@empresa.com", next: "/data-room?doc=d1" });
  });

  it("no envía un next externo", async () => {
    render(<MemoryRouter initialEntries={["/login?next=%2F%2Fevil.com"]}><Login /></MemoryRouter>);
    type("ana@empresa.com");
    submit();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(String((posts()[0][1] as RequestInit).body))).toEqual({ email: "ana@empresa.com" });
  });
});
