import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { StrictMode } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import FundInvitation from "@/pages/FundInvitation";
import { FUND_INVITATION_URL } from "@/lib/fundInvitations";
import { GET_SESSION_URL } from "@/contexts/AuthContext";
import { lastWidget, resetTs, ts } from "@/test/turnstileMock";

// Página pública /invitacion-fondo (spec 3.5, 8.1, 8.2 y 8.3).

const TOKEN = "Ab_9-".repeat(8) + "xyz"; // 43 caracteres urlsafe
const EMAIL = "ana@acme.test";

type AuthLike = { loading: boolean; user: { id: string; email: string } | null; email: string | null };
let auth: AuthLike = { loading: false, user: null, email: null };
vi.mock("@/contexts/AuthContext", async (orig) => ({
  ...(await orig<typeof import("@/contexts/AuthContext")>()),
  useOptionalAuth: () => auth,
}));

vi.mock("@/lib/turnstile", async () => (await import("@/test/turnstileMock")).turnstileModule);

const PREVIEW = {
  fund_name: "Fondo Austral",
  inviter_name: "Laura Pérez",
  email: EMAIL,
  expires_at: "2026-11-23T15:00:00Z",
};

function json(status: number, body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
}

type Route = { preview?: () => Promise<Response>; redeem?: () => Promise<Response>; session?: () => Promise<Response> };
let fetchMock: ReturnType<typeof vi.fn>;
let assign: ReturnType<typeof vi.fn>;
let loc: { pathname: string; search: string; hash: string; href: string; origin: string; assign: typeof assign };
let replaceSpy: ReturnType<typeof vi.fn>;

function routes(r: Route) {
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (url === FUND_INVITATION_URL) {
      const action = JSON.parse(String(init?.body ?? "{}")).action;
      if (action === "preview") return (r.preview ?? (() => json(200, PREVIEW)))();
      if (action === "redeem") return (r.redeem ?? (() => json(200, { company_id: "c1", company_name: "Acme", redirect: "/dashboard" })))();
    }
    if (url === GET_SESSION_URL) return (r.session ?? (() => json(200, { email: EMAIL, role: "user", company_id: "c1" })))();
    return json(500, {});
  });
}

const calls = (action: string) =>
  fetchMock.mock.calls.filter(([u, i]) => u === FUND_INVITATION_URL && JSON.parse(String(i?.body ?? "{}")).action === action);

function setHash(hash: string) {
  loc = {
    pathname: "/invitacion-fondo",
    search: "",
    hash,
    href: `https://platform.cloudvalley.vc/invitacion-fondo${hash}`,
    origin: "https://platform.cloudvalley.vc",
    assign,
  };
  vi.stubGlobal("location", loc);
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/invitacion-fondo"]}>
      <FundInvitation />
    </MemoryRouter>
  );

async function fillForm(startup = "Acme", name = "Ana Gómez") {
  fireEvent.change(await screen.findByLabelText("Nombre de tu startup"), { target: { value: startup } });
  fireEvent.change(screen.getByLabelText("Tu nombre"), { target: { value: name } });
}
const submitButton = () => screen.getByRole("button", { name: "Crear mi startup y conectarla" });

beforeEach(() => {
  resetTs();
  auth = { loading: false, user: null, email: null };
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  assign = vi.fn();
  setHash(`#token=${TOKEN}`);
  // El fragmento se quita de verdad: la "recarga" posterior ve la URL limpia.
  replaceSpy = vi.fn((_s: unknown, _t: string, url?: string | URL | null) => {
    const u = String(url ?? "");
    loc.hash = u.includes("#") ? u.slice(u.indexOf("#")) : "";
    loc.href = `https://platform.cloudvalley.vc${u}`;
  });
  vi.spyOn(window.history, "replaceState").mockImplementation(replaceSpy as never);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("FundInvitation: token y URL", () => {
  it("quita el fragmento de la URL antes del POST", async () => {
    routes({});
    renderPage();
    await screen.findByText("Fondo Austral");
    expect(replaceSpy).toHaveBeenCalled();
    const [, , url] = replaceSpy.mock.calls[0];
    expect(String(url)).toBe("/invitacion-fondo");
    expect(String(url)).not.toContain(TOKEN);
    // replaceState ocurre antes del primer fetch.
    expect(replaceSpy.mock.invocationCallOrder[0]).toBeLessThan(fetchMock.mock.invocationCallOrder[0]);
    // El token va en el cuerpo del POST, nunca en la URL pedida.
    const [u, init] = calls("preview")[0];
    expect(u).not.toContain(TOKEN);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ action: "preview", token: TOKEN });
  });

  it("sin token en el fragmento muestra el error único sin pedir nada", async () => {
    setHash("");
    routes({});
    renderPage();
    expect(await screen.findByText("No pudimos abrir esta invitación. Escríbele a quien te la envió.")).toBeInTheDocument();
    expect(calls("preview")).toHaveLength(0);
  });

  it("un token en la query no se usa", async () => {
    setHash("");
    loc.search = `?token=${TOKEN}`;
    routes({});
    renderPage();
    await screen.findByText("No pudimos abrir esta invitación. Escríbele a quien te la envió.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("FundInvitation: vista previa", () => {
  it("vista previa con los cinco datos y sin tope", async () => {
    routes({
      preview: () =>
        json(200, { ...PREVIEW, connection_cap: 37, plan_valid_until: "2031-05-05T00:00:00Z", available: 29 }),
    });
    renderPage();
    expect(await screen.findByRole("heading", { name: "Te invitaron a unirte a CloudValley" })).toBeInTheDocument();
    expect(screen.getByText("Fondo Austral")).toBeInTheDocument();
    expect(screen.getByText("Laura Pérez")).toBeInTheDocument();
    expect(screen.getByText(EMAIL)).toBeInTheDocument();
    // El correo no es editable: no hay un campo con ese valor.
    expect(screen.queryByDisplayValue(EMAIL)).toBeNull();
    expect(screen.getByText(new Date(PREVIEW.expires_at).toLocaleDateString("es-AR"))).toBeInTheDocument();
    expect(
      screen.getByText("Al continuar se crea tu cuenta con este correo. Fondo Austral podrá ver lo que decidas compartir.")
    ).toBeInTheDocument();
    const text = document.body.textContent ?? "";
    expect(text).not.toContain("37");
    expect(text).not.toContain("29");
    expect(text).not.toContain("2031");
    expect(text).not.toMatch(/tope|cupo/i);
  });

  it("aunque el servidor mande plan, la vista previa no nombra Basic ni Premium", async () => {
    routes({ preview: () => json(200, { ...PREVIEW, plan: "premium" }) });
    renderPage();
    await screen.findByText("Fondo Austral");
    expect(screen.queryByText(/El fondo cubre tu plan/)).toBeNull();
    expect(document.body.textContent).not.toMatch(/Basic|Premium/);
  });

  it.each([
    ["sin fund_name", { ...PREVIEW, fund_name: undefined }],
    ["sin email", { ...PREVIEW, email: "" }],
  ])("una respuesta 200 %s se trata como enlace no disponible", async (_n, body) => {
    routes({ preview: () => json(200, body) });
    renderPage();
    expect(await screen.findByText("No pudimos abrir esta invitación. Escríbele a quien te la envió.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Nombre de tu startup")).toBeNull();
  });
});

describe("FundInvitation: errores", () => {
  it("error único sin prometer enlace nuevo", async () => {
    routes({ preview: () => json(404, { code: "invitation_unavailable" }) });
    renderPage();
    expect(await screen.findByText("No pudimos abrir esta invitación. Escríbele a quien te la envió.")).toBeInTheDocument();
    expect(screen.getByText("Si necesitas ayuda, escribe a team@cloudvalley.vc.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/nuevo enlace|enlace nuevo|pide uno|pídele/i);
  });

  it("todo rechazo muestra el mismo texto genérico con la salida por Conexiones, sin revelar el motivo", async () => {
    routes({ preview: () => json(404, { code: "invitation_unavailable" }) });
    renderPage();
    expect(
      await screen.findByText("Si ya usas CloudValley con otra cuenta, entra a Conexiones y solicita la conexión con el fondo."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir a Conexiones" })).toHaveAttribute("href", "/conexiones");
    expect(document.body.textContent).not.toMatch(/venci|revoc|cupo|agotad|plan/i);
  });

  it.each([401, 403, 415])("un %i de la vista previa no habla de sesión ni de permisos", async (status) => {
    routes({ preview: () => json(status, {}) });
    renderPage();
    expect(await screen.findByText("No pudimos abrir esta invitación. Escríbele a quien te la envió.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/sesión venció|permiso/i);
  });

  it("503 en la vista previa es error temporal y se puede reintentar", async () => {
    let n = 0;
    routes({ preview: () => (++n === 1 ? json(503, { code: "temporarily_unavailable" }) : json(200, PREVIEW)) });
    renderPage();
    expect(await screen.findByText("No pudimos completar la operación ahora. Vuelve a intentarlo.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Fondo Austral")).toBeInTheDocument();
    // El reintento usa el token en memoria.
    expect(JSON.parse(calls("preview")[1][1].body).token).toBe(TOKEN);
  });

  it("429 en la vista previa muestra demasiados intentos", async () => {
    routes({ preview: () => json(429, { code: "rate_limited" }) });
    renderPage();
    expect(await screen.findByText("Hiciste demasiados intentos. Vuelve a intentarlo en unos minutos.")).toBeInTheDocument();
  });

  it("409 se muestra en el campo del nombre", async () => {
    routes({ redeem: () => json(409, { code: "startup_name_taken" }) });
    renderPage();
    await fillForm();
    fireEvent.click(submitButton());
    const msg = await screen.findByText("Ya existe una startup con ese nombre. Prueba con otro.");
    const input = screen.getByLabelText("Nombre de tu startup");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")).toContain(msg.id);
    // El formulario sigue disponible para probar otro nombre.
    expect(submitButton()).not.toBeDisabled();
  });

  it("429 al canjear muestra demasiados intentos y conserva el formulario", async () => {
    routes({ redeem: () => json(429, { code: "rate_limited" }) });
    renderPage();
    await fillForm();
    fireEvent.click(submitButton());
    expect(await screen.findByText("Hiciste demasiados intentos. Vuelve a intentarlo en unos minutos.")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre de tu startup")).toBeInTheDocument();
  });

  it("503 al canjear es error temporal", async () => {
    routes({ redeem: () => json(503, { code: "temporarily_unavailable" }) });
    renderPage();
    await fillForm();
    fireEvent.click(submitButton());
    expect(await screen.findByText("No pudimos completar la operación ahora. Vuelve a intentarlo.")).toBeInTheDocument();
    expect(submitButton()).not.toBeDisabled();
  });

  it.each([401, 403, 404, 415])("un %i al canjear muestra el error único, sin sesión ni permisos", async (status) => {
    routes({ redeem: () => json(status, status === 404 ? { code: "invitation_unavailable" } : {}) });
    renderPage();
    await fillForm();
    fireEvent.click(submitButton());
    expect(await screen.findByText("No pudimos abrir esta invitación. Escríbele a quien te la envió.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/sesión venció|permiso/i);
  });
});

describe("FundInvitation: sesión", () => {
  it("aviso de sesión ajena", async () => {
    auth = { loading: false, user: { id: "x", email: "otro@fondo.test" }, email: "otro@fondo.test" };
    routes({});
    renderPage();
    await fillForm();
    fireEvent.click(submitButton());
    const aviso = await screen.findByText(
      "Ya hay una sesión abierta con otra cuenta. Si continúas, se cerrará esa sesión y entrarás con la cuenta nueva."
    );
    expect(aviso).toBeInTheDocument();
    // Nada se canjea sin confirmar.
    expect(calls("redeem")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await waitFor(() => expect(calls("redeem")).toHaveLength(1));
  });

  it("cancelar el aviso de sesión ajena no canjea", async () => {
    auth = { loading: false, user: { id: "x", email: "otro@fondo.test" }, email: "otro@fondo.test" };
    routes({});
    renderPage();
    await fillForm();
    fireEvent.click(submitButton());
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    expect(calls("redeem")).toHaveLength(0);
    expect(submitButton()).toBeInTheDocument();
  });

  it("éxito: canjea con los datos del formulario y redirige a /dashboard", async () => {
    routes({});
    renderPage();
    await fillForm(" Acme ", "Ana Gómez");
    fireEvent.click(submitButton());
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/dashboard"));
    const [, init] = calls("redeem")[0];
    expect(init.credentials).toBe("include");
    expect(JSON.parse(init.body)).toEqual({ action: "redeem", token: TOKEN, startup_name: "Acme", full_name: "Ana Gómez" });
    // Se confirma la sesión con get-session antes de redirigir.
    expect(fetchMock.mock.calls.some(([u]) => u === GET_SESSION_URL)).toBe(true);
  });

  it("fallback sin sesión", async () => {
    routes({ session: () => json(401, {}) });
    renderPage();
    await fillForm();
    fireEvent.click(submitButton());
    expect(await screen.findByText("Tu cuenta quedó creada. Entra desde Iniciar sesión con este correo.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Iniciar sesión" })).toHaveAttribute("href", "/login");
    expect(assign).not.toHaveBeenCalled();
    expect(calls("redeem")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Crear mi startup y conectarla" })).toBeNull();
  });

  it("fallback si get-session ve otra cuenta", async () => {
    routes({ session: () => json(200, { email: "otro@fondo.test", role: "investor" }) });
    renderPage();
    await fillForm();
    fireEvent.click(submitButton());
    expect(await screen.findByText("Tu cuenta quedó creada. Entra desde Iniciar sesión con este correo.")).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });
});

describe("FundInvitation: resultado incierto (spec 4.5)", () => {
  const network = () => Promise.reject(new TypeError("Failed to fetch"));
  function sequence(...steps: Array<() => Promise<Response>>) {
    let i = 0;
    return () => steps[Math.min(i++, steps.length - 1)]();
  }
  async function twoAttempts() {
    await fillForm();
    fireEvent.click(submitButton());
    await screen.findByText("No pudimos completar la operación ahora. Vuelve a intentarlo.");
    fireEvent.click(submitButton());
  }

  it("status 0 seguido de 404 muestra el fallback", async () => {
    routes({ redeem: sequence(network, () => json(404, { code: "invitation_unavailable" })) });
    renderPage();
    await twoAttempts();
    expect(await screen.findByText("Tu cuenta quedó creada. Entra desde Iniciar sesión con este correo.")).toBeInTheDocument();
  });

  it("503 seguido de 404 no muestra el fallback", async () => {
    routes({ redeem: sequence(() => json(503, { code: "temporarily_unavailable" }), () => json(404, { code: "invitation_unavailable" })) });
    renderPage();
    await twoAttempts();
    expect(await screen.findByText("No pudimos abrir esta invitación. Escríbele a quien te la envió.")).toBeInTheDocument();
    expect(screen.queryByText(/Tu cuenta quedó creada/)).toBeNull();
  });

  it.each([403, 415, 401])("status 0 seguido de %i muestra el error único y no el fallback", async (status) => {
    routes({ redeem: sequence(network, () => json(status, {})) });
    renderPage();
    await twoAttempts();
    expect(await screen.findByText("No pudimos abrir esta invitación. Escríbele a quien te la envió.")).toBeInTheDocument();
    expect(screen.queryByText(/Tu cuenta quedó creada/)).toBeNull();
  });

  it("un 404 sin intento incierto previo muestra el error único", async () => {
    routes({ redeem: () => json(404, { code: "invitation_unavailable" }) });
    renderPage();
    await fillForm();
    fireEvent.click(submitButton());
    expect(await screen.findByText("No pudimos abrir esta invitación. Escríbele a quien te la envió.")).toBeInTheDocument();
    expect(screen.queryByText(/Tu cuenta quedó creada/)).toBeNull();
  });
});

describe("FundInvitation: location del router", () => {
  function HashProbe() {
    const { hash } = useLocation();
    return <span data-testid="router-hash">{hash}</span>;
  }

  it("tras leer el token, useLocation().hash queda vacío y la vista previa se pide una sola vez", async () => {
    routes({});
    render(
      <MemoryRouter initialEntries={[`/invitacion-fondo#token=${TOKEN}`]}>
        <FundInvitation />
        <HashProbe />
      </MemoryRouter>
    );
    await screen.findByText("Fondo Austral");
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByTestId("router-hash").textContent).toBe("");
    expect(calls("preview")).toHaveLength(1);
  });

  it("en StrictMode el hash del router también queda vacío y la vista previa usa el token en memoria", async () => {
    routes({});
    render(
      <StrictMode>
        <MemoryRouter initialEntries={[`/invitacion-fondo#token=${TOKEN}`]}>
          <FundInvitation />
          <HashProbe />
        </MemoryRouter>
      </StrictMode>
    );
    await screen.findByText("Fondo Austral");
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByTestId("router-hash").textContent).toBe("");
    // StrictMode monta el efecto dos veces (solo en desarrollo); la primera vista previa se descarta.
    const tokens = calls("preview").map(([, i]) => JSON.parse(i.body).token);
    expect(tokens.length).toBeGreaterThanOrEqual(1);
    expect(tokens.length).toBeLessThanOrEqual(2);
    expect(new Set(tokens)).toEqual(new Set([TOKEN]));
  });
});

describe("FundInvitation: un solo canje", () => {
  it("doble clic dentro del mismo act envía un solo canje", async () => {
    let release: (r: Response) => void = () => {};
    routes({ redeem: () => new Promise<Response>((res) => (release = res)) });
    renderPage();
    await fillForm();
    const btn = submitButton();
    act(() => {
      btn.click();
      btn.click();
    });
    expect(calls("redeem")).toHaveLength(1);
    await act(async () => {
      release(new Response(JSON.stringify({ company_id: "c1", company_name: "Acme", redirect: "/dashboard" }), { status: 200 }));
    });
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/dashboard"));
    expect(calls("redeem")).toHaveLength(1);
  });

  it("refrescar tras el éxito no crea otra startup", async () => {
    routes({});
    const first = renderPage();
    await fillForm();
    fireEvent.click(submitButton());
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/dashboard"));
    first.unmount();
    // Recarga: la URL ya no tiene el fragmento.
    expect(loc.hash).toBe("");
    renderPage();
    await screen.findByText("No pudimos abrir esta invitación. Escríbele a quien te la envió.");
    expect(calls("redeem")).toHaveLength(1);
    expect(calls("preview")).toHaveLength(1);
  });

  it("tras el fallback no se vuelve a canjear", async () => {
    routes({ session: () => json(401, {}) });
    renderPage();
    await fillForm();
    fireEvent.click(submitButton());
    await screen.findByText("Tu cuenta quedó creada. Entra desde Iniciar sesión con este correo.");
    await new Promise((r) => setTimeout(r, 20));
    expect(calls("redeem")).toHaveLength(1);
  });
});

describe("FundInvitation: textos", () => {
  const VOSEO = /\b(vos|sos|podés|tenés|cargá|escribí|probá|volvé|entrá|hacé|ingresá|querés|usted|su startup)\b/i;
  const PROHIBIDOS = /[—¡!]|\p{Extended_Pictographic}/u;

  it("textos sin voseo ni guiones largos", async () => {
    const vistas: string[] = [];
    routes({ redeem: () => json(409, { code: "startup_name_taken" }) });
    const r = renderPage();
    await fillForm();
    fireEvent.click(submitButton());
    await screen.findByText("Ya existe una startup con ese nombre. Prueba con otro.");
    vistas.push(document.body.textContent ?? "");
    r.unmount();
    setHash("");
    renderPage();
    await screen.findByText("No pudimos abrir esta invitación. Escríbele a quien te la envió.");
    vistas.push(document.body.textContent ?? "");
    for (const v of vistas) {
      expect(v).not.toMatch(VOSEO);
      expect(v).not.toMatch(PROHIBIDOS);
    }
    // Las cadenas del código fuente de la página tampoco.
    const src = readFileSync(join(__dirname, "FundInvitation.tsx"), "utf8");
    const literales = [...src.matchAll(/"([^"\n]*)"|>([^<>{}\n]+)</g)].map((m) => m[1] ?? m[2]).filter(Boolean);
    for (const l of literales) {
      expect(l).not.toMatch(VOSEO);
      expect(l).not.toMatch(/[—¡]|\p{Extended_Pictographic}/u);
    }
  });
});

describe("FundInvitation: Turnstile solo cuando el servidor lo exige (D117)", () => {
  const redeemBodies = () => calls("redeem").map(([, i]) => JSON.parse(i.body));

  it("sin clave en la vista previa y sin exigencia, no hay widget y el canje no lleva token", async () => {
    routes({});
    renderPage();
    await fillForm();
    expect(ts.opts).toHaveLength(0);
    fireEvent.click(submitButton());
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(redeemBodies()[0]).not.toHaveProperty("turnstile_token");
  });

  it("con clave en la vista previa muestra el widget (acción accept_invite) y espera el token", async () => {
    routes({ preview: () => json(200, { ...PREVIEW, turnstile_site_key: "0x4site" }) });
    renderPage();
    await fillForm();
    const w = await lastWidget();
    expect(w.sitekey).toBe("0x4site");
    expect(w.action).toBe("accept_invite");
    expect(submitButton()).toBeDisabled();
    act(() => w.callback("tok-7"));
    await waitFor(() => expect(submitButton()).toBeEnabled());
    fireEvent.click(submitButton());
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(redeemBodies()[0]).toMatchObject({ action: "redeem", turnstile_token: "tok-7" });
  });

  it("captcha_required al canjear: no consume nada, muestra el widget y se puede reintentar", async () => {
    let n = 0;
    routes({
      redeem: () =>
        n++ === 0
          ? json(400, { code: "captcha_required", turnstile_site_key: "0x4site" })
          : json(200, { company_id: "c1", company_name: "Acme", redirect: "/dashboard" }),
    });
    renderPage();
    await fillForm();
    fireEvent.click(submitButton());
    const w = await lastWidget();
    expect(screen.getByRole("alert")).toHaveTextContent("Confirma que eres una persona para continuar.");
    expect(assign).not.toHaveBeenCalled();
    expect(submitButton()).toBeDisabled();
    act(() => w.callback("tok-8"));
    await waitFor(() => expect(submitButton()).toBeEnabled());
    fireEvent.click(submitButton());
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(redeemBodies()[1]).toMatchObject({ turnstile_token: "tok-8" });
  });

  it("503 verification_unavailable: mensaje claro, sin redirección y con widget nuevo", async () => {
    routes({ preview: () => json(200, { ...PREVIEW, turnstile_site_key: "0x4site" }), redeem: () => json(503, { code: "verification_unavailable" }) });
    renderPage();
    await fillForm();
    const w = await lastWidget();
    act(() => w.callback("tok"));
    await waitFor(() => expect(submitButton()).toBeEnabled());
    fireEvent.click(submitButton());
    expect(await screen.findByText("No pudimos verificar que eres una persona. Prueba de nuevo en unos minutos")).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
    await lastWidget(2);
  });
});
