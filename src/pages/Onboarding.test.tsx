import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import Onboarding from "@/pages/Onboarding";
import { INVITE_STORAGE_KEY } from "@/hooks/useInviteParams";
import { lastWidget, resetTs, ts } from "@/test/turnstileMock";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/components/onboarding/OwnerOnboarding", () => ({ OwnerOnboarding: () => <div>alta del dueño</div> }));
vi.mock("@/components/onboarding/FundOwnerOnboarding", () => ({ FundOwnerOnboarding: () => <div>alta del dueño del fondo</div> }));
vi.mock("@/contexts/AuthContext", () => ({ GET_SESSION_URL: "/get-session", useAuth: () => auth.v }));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}
const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Where />
      <Onboarding />
    </MemoryRouter>
  );

vi.mock("@/lib/turnstile", async () => (await import("@/test/turnstileMock")).turnstileModule);

const fetchMock = vi.fn();
beforeEach(() => {
  resetTs();
  sessionStorage.clear();
  auth.v = {};
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("Onboarding: enlaces retirados (?role= e ?invite=)", () => {
  it.each(["/onboarding?invite=tok-secreto", "/onboarding?role=user", "/onboarding?role=investor", "/onboarding?role=admin"])(
    "%s muestra el enlace no válido y no envía nada",
    async (url) => {
      renderAt(url);
      expect(screen.getByText(/no es válido o ya venció/)).toBeInTheDocument();
      expect(screen.getByText("Pídele a quien te invitó que te comparta uno nuevo.")).toBeInTheDocument();
      expect(screen.queryByText("alta del dueño")).toBeNull();
      expect(screen.queryByRole("button", { name: "Enviar enlace" })).toBeNull();
      expect(screen.queryByText(/Te unís como/)).toBeNull();
      await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/onboarding"));
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it("el enlace no válido se mantiene al recargar sin parámetros en la URL", () => {
    sessionStorage.setItem(INVITE_STORAGE_KEY, JSON.stringify({ invite: "tok-secreto", savedAt: Date.now() }));
    renderAt("/onboarding");
    expect(screen.getByText(/no es válido o ya venció/)).toBeInTheDocument();
  });

  it("ofrece una salida a la pantalla de ingreso", () => {
    renderAt("/onboarding?role=user");
    expect(screen.getByRole("button", { name: "Ir a Ingresar" })).toBeInTheDocument();
  });
});

describe("Onboarding: según el rol", () => {
  it("sin invitación, el dueño de startup ve su alta", () => {
    renderAt("/onboarding");
    expect(screen.getByText("alta del dueño")).toBeInTheDocument();
  });

  it("el dueño de un fondo ve el alta del fondo", () => {
    auth.v = { role: "investor", fund_id: "f1", is_owner: true };
    renderAt("/onboarding");
    expect(screen.getByText("alta del dueño del fondo")).toBeInTheDocument();
  });

  it("un miembro del fondo no entra al alta del fondo", () => {
    auth.v = { role: "investor", fund_id: "f1", is_owner: false };
    renderAt("/onboarding");
    expect(screen.queryByText("alta del dueño del fondo")).toBeNull();
  });
});

describe("Onboarding: unirse con código (?code=) se mantiene", () => {
  it("sin sesión pide el email y manda solo email y join_code (nunca role ni invite_token)", async () => {
    fetchMock.mockImplementation(async (url: string) => (String(url).includes("get-session") ? new Response("{}", { status: 401 }) : new Response("{}", { status: 200 })));
    renderAt("/onboarding?code=abc123");
    expect(await screen.findByRole("heading", { name: "Únete a tu equipo" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Tu correo"), { target: { value: "a@b.co" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar enlace" }));
    expect(await screen.findByText("Revisa tu correo")).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([url]) => String(url).includes("accept-invite"));
    expect(JSON.parse(post![1].body)).toEqual({ email: "a@b.co", join_code: "ABC123" });
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/onboarding"));
  });

  it("con sesión envía la solicitud de unión con el código", async () => {
    fetchMock.mockImplementation(async (url: string) => new Response("{}", { status: String(url).includes("request-membership") ? 201 : 200 }));
    renderAt("/onboarding?code=abc123");
    // AUD-286: con sesión no se envía nada solo; primero hay que confirmar.
    const confirm = await screen.findByRole("button", { name: "Enviar solicitud" });
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("request-membership"))).toBe(false);
    fireEvent.click(confirm);
    expect(await screen.findByText("Solicitud enviada")).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([url]) => String(url).includes("request-membership"));
    expect(JSON.parse(post![1].body)).toEqual({ join_code: "abc123" });
  });

  it("un error temporal se explica en tú y deja reintentar", async () => {
    fetchMock.mockImplementation(async (url: string) => new Response("{}", { status: String(url).includes("request-membership") ? 500 : 200 }));
    renderAt("/onboarding?code=abc123");
    fireEvent.click(await screen.findByRole("button", { name: "Enviar solicitud" }));
    expect(await screen.findByText("No pudimos enviar tu solicitud")).toBeInTheDocument();
    expect(screen.getByText("Prueba de nuevo.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});

describe("Onboarding: Turnstile del canje con código solo cuando el servidor lo exige (D117)", () => {
  const acceptBodies = () => fetchMock.mock.calls.filter(([u]) => String(u).includes("accept-invite")).map(([, i]) => JSON.parse(i.body));
  const btn = () => screen.getByRole("button", { name: "Enviar enlace" });
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  const CONFIG_ON = { login_required: false, accept_invite_required: true, site_key: "0x4site" };
  /** get-session 401, GET público de configuración y POST de accept-invite. */
  const server = (config: unknown, accept: () => Response) =>
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).includes("get-session")) return json(401, {});
      if (String(url).includes("request-magic-link")) return json(200, config);
      if (String(url).includes("accept-invite") && init?.method === "POST") return accept();
      return json(200, {});
    });

  it("accept_invite_required: widget de entrada con acción accept_invite; el token viaja como turnstile_token", async () => {
    server(CONFIG_ON, () => json(200, {}));
    renderAt("/onboarding?code=abc123");
    fireEvent.change(await screen.findByLabelText("Tu correo"), { target: { value: "a@b.co" } });
    const w = await lastWidget();
    expect(w.sitekey).toBe("0x4site");
    expect(w.action).toBe("accept_invite");
    expect(btn()).toBeDisabled();
    act(() => w.callback("tok-9"));
    await waitFor(() => expect(btn()).toBeEnabled());
    fireEvent.click(btn());
    expect(await screen.findByText("Revisa tu correo")).toBeInTheDocument();
    expect(acceptBodies()).toEqual([{ email: "a@b.co", join_code: "ABC123", turnstile_token: "tok-9" }]);
  });

  it("con el interruptor apagado (solo login_required) no hay widget y el envío no lleva token", async () => {
    server({ login_required: true, accept_invite_required: false, site_key: "0x4site" }, () => json(200, {}));
    renderAt("/onboarding?code=abc123");
    fireEvent.change(await screen.findByLabelText("Tu correo"), { target: { value: "a@b.co" } });
    fireEvent.click(btn());
    expect(await screen.findByText("Revisa tu correo")).toBeInTheDocument();
    expect(ts.opts).toHaveLength(0);
    expect(acceptBodies()).toEqual([{ email: "a@b.co", join_code: "ABC123" }]);
  });

  it("captcha_failed: no dice 'Revisa tu correo', avisa y pide un widget nuevo", async () => {
    server(CONFIG_ON, () => json(400, { code: "captcha_failed" }));
    renderAt("/onboarding?code=abc123");
    fireEvent.change(await screen.findByLabelText("Tu correo"), { target: { value: "a@b.co" } });
    const w = await lastWidget();
    act(() => w.callback("tok-malo"));
    await waitFor(() => expect(btn()).toBeEnabled());
    fireEvent.click(btn());
    expect(await screen.findByText("No pudimos verificar que eres una persona. Vuelve a intentarlo.")).toBeInTheDocument();
    await lastWidget(2);
    expect(screen.queryByText("Revisa tu correo")).toBeNull();
    expect(btn()).toBeDisabled();
  });

  it("503 verification_unavailable: mensaje claro y el formulario sigue disponible", async () => {
    server(CONFIG_ON, () => json(503, { code: "verification_unavailable" }));
    renderAt("/onboarding?code=abc123");
    fireEvent.change(await screen.findByLabelText("Tu correo"), { target: { value: "a@b.co" } });
    const w = await lastWidget();
    act(() => w.callback("tok"));
    await waitFor(() => expect(btn()).toBeEnabled());
    fireEvent.click(btn());
    expect(await screen.findByText("No pudimos verificar que eres una persona. Prueba de nuevo en unos minutos")).toBeInTheDocument();
    expect(screen.queryByText("Revisa tu correo")).toBeNull();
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

describe("Onboarding con código: sin casillas antes de comprobar el correo (D128)", () => {
  it("con aceptación obligatoria solo informa y enlaza: envía sin casillas ni aceptación", async () => {
    stubObserver();
    const sent: Record<string, unknown>[] = [];
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      const u = String(url);
      if (u.includes("get-session")) return new Response("{}", { status: 401 });
      if (u.endsWith("/legal")) return new Response(JSON.stringify(LEGAL_ON));
      if (u.includes("accept-invite") && init?.method === "POST") sent.push(JSON.parse(String(init.body)));
      return new Response("{}");
    });
    renderAt("/onboarding?code=abc123");
    fireEvent.change(await screen.findByLabelText("Tu correo"), { target: { value: "a@b.co" } });
    expect(await screen.findByTestId("form-legal")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
    const btn = screen.getByRole("button", { name: "Enviar enlace" });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).not.toHaveProperty("legal");
  });
});
