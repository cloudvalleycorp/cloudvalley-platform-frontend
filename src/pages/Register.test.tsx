import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import Register from "@/pages/Register";
import { REGISTER_PERSON_URL } from "@/lib/registerLink";

const auth = vi.hoisted(() => ({ v: { user: null, loading: false, email: null, signOut: () => Promise.resolve() } as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));

const TOKEN = "Ab_9-".repeat(8) + "xyz";
const SITE_KEY = "0x4AAAAAAA-site";

type Opts = { sitekey: string; action?: string; callback: (t: string) => void };
const turnstile = vi.hoisted(() => ({ opts: [] as Opts[], removed: 0, fail: false }));
vi.mock("@/lib/turnstile", () => ({
  TURNSTILE_ACTION_REGISTER: "register",
  resetTurnstileLoad: () => {},
  loadTurnstile: () =>
    turnstile.fail
      ? Promise.reject(new Error("x"))
      : Promise.resolve({
          render: (_c: HTMLElement, o: Opts) => (turnstile.opts.push(o), `w${turnstile.opts.length}`),
          reset: () => {},
          remove: () => {
            turnstile.removed += 1;
          },
        }),
}));

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }));
let fetchMock: ReturnType<typeof vi.fn>;
let handlers: { preview?: () => Promise<Response>; register?: (b: Record<string, unknown>) => Promise<Response> };

const bodies = (action: string) =>
  fetchMock.mock.calls
    .filter(([u]) => u === REGISTER_PERSON_URL)
    .map(([, i]) => JSON.parse(String(i.body)))
    .filter((b) => b.action === action);

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search + l.hash}</div>;
}
const renderAt = (entry: string) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Where />
      <Register />
    </MemoryRouter>,
  );

beforeEach(() => {
  auth.v = { user: null, loading: false, email: null, signOut: () => Promise.resolve() };
  turnstile.opts = [];
  turnstile.removed = 0;
  turnstile.fail = false;
  handlers = {};
  fetchMock = vi.fn((_url: string, init: RequestInit) => {
    const b = JSON.parse(String(init.body));
    if (b.action === "preview") {
      return (handlers.preview ?? (() => json(200, { ui: "startup", offer: "create_startup_or_join", turnstile_site_key: SITE_KEY })))();
    }
    return (handlers.register ?? (() => json(200, { message: "ok" })))(b);
  });
  vi.stubGlobal("fetch", fetchMock);
  window.history.replaceState(null, "", `/r#k=${TOKEN}`);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const solve = (token = "cf-token") => act(() => turnstile.opts[turnstile.opts.length - 1].callback(token));
const sendBtn = () => screen.getByRole("button", { name: "Enviar enlace de acceso" });
const typeEmail = (v = "ana@startup.com") => fireEvent.change(screen.getByLabelText("Tu correo"), { target: { value: v } });

describe("Register /r: token y vista previa", () => {
  it("quita el token del fragmento y del router antes del primer POST y lo manda solo en el cuerpo", async () => {
    renderAt(`/r#k=${TOKEN}`);
    await screen.findByLabelText("Tu correo");
    expect(window.location.hash).toBe("");
    expect(screen.getByTestId("where").textContent).toBe("/r");
    expect(bodies("preview")).toEqual([{ action: "preview", link_token: TOKEN }]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(REGISTER_PERSON_URL);
    expect(String(url)).not.toContain(TOKEN);
    expect(init.credentials).toBe("omit");
    expect(Object.keys(JSON.parse(init.body)).join(",")).not.toMatch(/role|kind|signup/);
  });

  it("el token en la query no se usa: enlace no disponible y sin llamadas", async () => {
    window.history.replaceState(null, "", `/r?k=${TOKEN}`);
    renderAt(`/r?k=${TOKEN}`);
    expect(await screen.findByText(/Este enlace no está disponible/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("where").textContent).toBe("/r");
  });

  it("token con forma inválida: no disponible, sin llamadas", async () => {
    window.history.replaceState(null, "", "/r#k=corto");
    renderAt("/r#k=corto");
    expect(await screen.findByText(/Este enlace no está disponible/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("404 uniforme: mensaje único, sin distinguir motivo, con salida a Ingresar", async () => {
    handlers.preview = () => json(404, { code: "link_unavailable" });
    renderAt(`/r#k=${TOKEN}`);
    expect(await screen.findByText(/Este enlace no está disponible/)).toBeInTheDocument();
    expect(screen.getByText(/Si recargaste la página, abre otra vez el enlace/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir a Ingresar" })).toHaveAttribute("href", "/login");
  });

  it("vista previa con tipo desconocido: no disponible", async () => {
    handlers.preview = () => json(200, { ui: "admin", offer: "x", turnstile_site_key: SITE_KEY });
    renderAt(`/r#k=${TOKEN}`);
    expect(await screen.findByText(/Este enlace no está disponible/)).toBeInTheDocument();
  });

  it("503 en la vista previa: error temporal con Reintentar", async () => {
    let n = 0;
    handlers.preview = () => (++n === 1 ? json(503, {}) : json(200, { ui: "fund", offer: "create_fund", turnstile_site_key: SITE_KEY }));
    renderAt(`/r#k=${TOKEN}`);
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Crea tu cuenta para tu fondo")).toBeInTheDocument();
  });

  it("el tipo sale de la vista previa del servidor y el widget usa la clave y la acción del servidor", async () => {
    renderAt(`/r#k=${TOKEN}`);
    expect(await screen.findByText(/unirte a una startup o crear la tuya/)).toBeInTheDocument();
    await waitFor(() => expect(turnstile.opts[0]).toMatchObject({ sitekey: SITE_KEY, action: "register" }));
  });
});

describe("Register /r: envío", () => {
  it("manda correo y token de Turnstile, y muestra el mensaje genérico con espera para pedir otro", async () => {
    renderAt(`/r#k=${TOKEN}`);
    await screen.findByLabelText("Tu correo");
    await waitFor(() => expect(turnstile.opts).toHaveLength(1));
    typeEmail("  ana@startup.com ");
    expect(sendBtn()).toBeDisabled();
    solve();
    await waitFor(() => expect(sendBtn()).toBeEnabled());
    fireEvent.click(sendBtn());
    expect(await screen.findByText(/recibirás un correo en breve\. El enlace dura 15 minutos y puedes pedir otro\./)).toBeInTheDocument();
    expect(bodies("register")).toEqual([{ action: "register", link_token: TOKEN, email: "ana@startup.com", turnstile_token: "cf-token" }]);
    expect(screen.getByRole("button", { name: /Pedir otro correo en \d+ s/ })).toBeDisabled();
  });

  it("tras la espera permite pedir otro y exige una verificación nueva", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAt(`/r#k=${TOKEN}`);
    await screen.findByLabelText("Tu correo");
    await waitFor(() => expect(turnstile.opts).toHaveLength(1));
    typeEmail();
    solve();
    fireEvent.click(sendBtn());
    await screen.findByText(/recibirás un correo/);
    for (let i = 0; i < 61; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000);
      });
    }
    fireEvent.click(screen.getByRole("button", { name: "Pedir otro correo" }));
    expect(await screen.findByLabelText("Tu correo")).toHaveValue("ana@startup.com");
    expect(sendBtn()).toBeDisabled();
    expect(turnstile.removed).toBeGreaterThan(0);
  });

  it("correo con mal formato: avisa y no envía", async () => {
    renderAt(`/r#k=${TOKEN}`);
    await screen.findByLabelText("Tu correo");
    await waitFor(() => expect(turnstile.opts).toHaveLength(1));
    typeEmail("hola");
    solve();
    fireEvent.click(sendBtn());
    expect(await screen.findByText(/Revisa el correo/)).toBeInTheDocument();
    expect(bodies("register")).toHaveLength(0);
  });

  it("captcha_failed: error con reintento, widget nuevo y correo conservado", async () => {
    handlers.register = () => json(400, { code: "captcha_failed" });
    renderAt(`/r#k=${TOKEN}`);
    await screen.findByLabelText("Tu correo");
    await waitFor(() => expect(turnstile.opts).toHaveLength(1));
    typeEmail();
    solve();
    fireEvent.click(sendBtn());
    expect(await screen.findByText("No pudimos verificar que eres una persona. Vuelve a intentarlo.")).toBeInTheDocument();
    expect(screen.getByLabelText("Tu correo")).toHaveValue("ana@startup.com");
    expect(sendBtn()).toBeDisabled();
    await waitFor(() => expect(turnstile.opts.length).toBeGreaterThan(1));
  });

  it("verification_unavailable (503): mensaje propio", async () => {
    handlers.register = () => json(503, { code: "verification_unavailable" });
    renderAt(`/r#k=${TOKEN}`);
    await screen.findByLabelText("Tu correo");
    await waitFor(() => expect(turnstile.opts).toHaveLength(1));
    typeEmail();
    solve();
    fireEvent.click(sendBtn());
    expect(await screen.findByText(/No pudimos completar la verificación ahora/)).toBeInTheDocument();
  });

  it("AUD-064: un 429 es un error de formulario, no 'enlace no disponible'", async () => {
    handlers.register = () => json(429, { code: "rate_limited" });
    renderAt(`/r#k=${TOKEN}`);
    await screen.findByLabelText("Tu correo");
    await waitFor(() => expect(turnstile.opts).toHaveLength(1));
    typeEmail();
    solve();
    fireEvent.click(sendBtn());
    expect(await screen.findByText("Demasiados intentos. Espera un momento y prueba de nuevo.")).toBeInTheDocument();
    expect(screen.getByLabelText("Tu correo")).toBeInTheDocument();
    expect(screen.queryByText(/no está disponible/)).toBeNull();
  });

  it("invalid_name: aparece el nombre de la startup y se reenvía con el mismo token de Turnstile", async () => {
    let n = 0;
    handlers.register = () => (++n === 1 ? json(400, { code: "invalid_name" }) : json(200, { message: "ok" }));
    renderAt(`/r#k=${TOKEN}`);
    await screen.findByLabelText("Tu correo");
    await waitFor(() => expect(turnstile.opts).toHaveLength(1));
    typeEmail();
    solve();
    fireEvent.click(sendBtn());
    const name = await screen.findByLabelText("Nombre de tu startup");
    expect(screen.getByText("Escribe un nombre válido para tu startup.")).toBeInTheDocument();
    fireEvent.change(name, { target: { value: "Maritos" } });
    fireEvent.click(sendBtn());
    await screen.findByText(/recibirás un correo/);
    expect(bodies("register")[1]).toMatchObject({ startup_name: "Maritos", turnstile_token: "cf-token" });
  });

  it("doble clic envía una sola vez", async () => {
    renderAt(`/r#k=${TOKEN}`);
    await screen.findByLabelText("Tu correo");
    await waitFor(() => expect(turnstile.opts).toHaveLength(1));
    typeEmail();
    solve();
    const btn = sendBtn();
    fireEvent.click(btn);
    fireEvent.click(btn);
    await screen.findByText(/recibirás un correo/);
    expect(bodies("register")).toHaveLength(1);
  });

  it("si el widget no carga: lo dice y permite reintentar la verificación", async () => {
    turnstile.fail = true;
    renderAt(`/r#k=${TOKEN}`);
    expect(await screen.findByText(/No pudimos cargar la verificación/)).toBeInTheDocument();
    turnstile.fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar verificación" }));
    await waitFor(() => expect(turnstile.opts.length).toBe(1));
    expect(screen.getByText("Cargando verificación…")).toBeInTheDocument();
  });

  it("el texto no usa 'gratis', precios, exclamaciones ni guiones largos", async () => {
    renderAt(`/r#k=${TOKEN}`);
    await screen.findByLabelText("Tu correo");
    expect(document.body.textContent).not.toMatch(/gratis|sin costo|USD|\$|!|—|–/i);
  });
});

const LEGAL_ON = {
  mode: "required",
  terms: { version: "1.0", url: "https://www.cloudvalley.vc/t", label: "Acepto los Términos." },
  privacy: { version: "1.0", url: "https://www.cloudvalley.vc/p", label: "Lee la Política de privacidad." },
  dpa: { version: "1.0", url: "https://www.cloudvalley.vc/d", label: "Declaro actuar por {org}." },
  marketing_label: "Quiero recibir novedades.",
};
const stubObserver = () =>
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });

describe("Register /r: sin casillas antes de comprobar el correo (D128)", () => {
  it("con aceptación obligatoria solo informa y enlaza: no pide casillas ni envía aceptación, ni en el enlace de un fondo", async () => {
    stubObserver();
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url: string, init: RequestInit) => (String(url).endsWith("/legal") ? json(200, LEGAL_ON) : base(url, init)));
    handlers.preview = () => json(200, { ui: "startup", offer: "x", turnstile_site_key: SITE_KEY, legal_required: ["terms", "dpa"] });
    renderAt(`/r#k=${TOKEN}`);
    expect(await screen.findByTestId("form-legal")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
    typeEmail();
    await waitFor(() => expect(turnstile.opts.length).toBeGreaterThan(0));
    solve();
    expect(sendBtn()).toBeEnabled();
    fireEvent.click(sendBtn());
    await waitFor(() => expect(bodies("register")).toHaveLength(1));
    expect(bodies("register")[0]).not.toHaveProperty("legal");
  });
});

describe("Register /r con sesión abierta (AUD-347)", () => {
  it("avisa con qué correo ya ingresó y no muestra el formulario ni consume el token", async () => {
    auth.v = { user: { id: "u", email: "ana@startup.com" }, loading: false, email: "ana@startup.com", signOut: () => Promise.resolve() };
    renderAt(`/r#k=${TOKEN}`);
    expect(await screen.findByText("Ya ingresaste como ana@startup.com")).toBeTruthy();
    expect(screen.queryByLabelText("Tu correo")).toBeNull();
    expect(bodies("register")).toEqual([]);
  });
});
