import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { LegalGate } from "@/components/legal/LegalGate";
import { FormLegalBlock, PublicLegalLinks } from "@/components/legal/LegalParts";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { API_BASE_URL } from "@/lib/apiConfig";
import { installReadOnlyFetchGuard } from "@/lib/readOnly";
import { AAIP_LEGEND, EMPTY_CHECKS, TERMS_REQUIRED_EVENT, formLegalMissing, formLegalPayload, type FormLegalState, type PublicLegal } from "@/lib/legal";

const nav = vi.hoisted(() => ({ redirectToLogin: vi.fn() }));
vi.mock("@/lib/navigation", async (orig) => ({ ...(await orig<typeof import("@/lib/navigation")>()), redirectToLogin: nav.redirectToLogin }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const T = { key: "terms", version: "1.0", url: "https://www.cloudvalley.vc/t", label: "Acepto los Términos y condiciones (versión 1.0)." };
const D = { key: "dpa", version: "1.0", url: "https://www.cloudvalley.vc/d", label: "Declaro que puedo actuar en nombre de Acme (versión 1.0)." };
const legalOf = (over: Record<string, unknown> = {}) => ({
  mode: "required",
  pending: [T, D],
  terms: { version: "1.0", url: T.url },
  privacy: { version: "2.0", url: "https://www.cloudvalley.vc/p", label: "Lee en la Política de privacidad." },
  dpa: { version: "1.0", url: D.url },
  marketing_label: "Quiero recibir novedades.",
  marketing_opt_in: null,
  ...over,
});

let sessionLegal: unknown;
let post: () => Response;
let bodies: Record<string, unknown>[];

beforeEach(() => {
  vi.clearAllMocks();
  // El Checkbox de Radix dentro de un formulario usa ResizeObserver, que jsdom no trae.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  bodies = [];
  sessionLegal = legalOf();
  post = () => json({ ok: true, pending: [], marketing_opt_in: false });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
    if (init?.method === "POST") {
      bodies.push(JSON.parse(String(init.body)));
      return post();
    }
    return json({ email: "a@b.co", role: "user", user_id: "u1", full_name: "Ana", ...(sessionLegal === undefined ? {} : { legal: sessionLegal }) });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const renderGate = () =>
  render(
    <MemoryRouter>
      <AuthProvider>
        <LegalGate>
          <p>contenido de la ruta</p>
        </LegalGate>
      </AuthProvider>
    </MemoryRouter>,
  );
const accept = () => screen.getByRole("button", { name: "Aceptar y continuar" });
const checkAll = () => {
  fireEvent.click(screen.getByRole("checkbox", { name: T.label }));
  fireEvent.click(screen.getByRole("checkbox", { name: D.label }));
};

describe("LegalGate", () => {
  it("con pendientes no muestra la ruta; casillas sin marcar, leyenda AAIP y sin casilla de edad", async () => {
    renderGate();
    expect(await screen.findByRole("heading", { name: "Antes de continuar" })).toBeInTheDocument();
    expect(screen.queryByText("contenido de la ruta")).toBeNull();
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(3);
    boxes.forEach((b) => expect(b).not.toBeChecked());
    expect(accept()).toBeDisabled();
    expect(screen.getByTestId("aaip-legend")).toHaveTextContent(AAIP_LEGEND);
    expect(document.body.textContent).not.toMatch(/18 años|mayor de edad/i);
  });

  it("acepta con las obligatorias (marketing aparte y opcional) y deja pasar", async () => {
    renderGate();
    await screen.findByRole("heading", { name: "Antes de continuar" });
    checkAll();
    fireEvent.click(accept());
    expect(await screen.findByText("contenido de la ruta")).toBeVisible();
    expect(bodies[0]).toEqual({ action: "accept", accepted: ["terms", "dpa"], versions: { terms: "1.0", dpa: "1.0", privacy: "2.0" }, marketing: false, screen: "legal_gate", locale: "es" });
  });

  it("503: error con reintento sin perder las marcas", async () => {
    post = () => json({ code: "temporarily_unavailable" }, 503);
    renderGate();
    await screen.findByRole("heading", { name: "Antes de continuar" });
    checkAll();
    fireEvent.click(accept());
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos guardar tu aceptación");
    expect(screen.getByRole("checkbox", { name: T.label })).toBeChecked();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeEnabled();
  });

  it("409 de versión: avisa, relee la sesión y desmarca", async () => {
    post = () => {
      sessionLegal = legalOf({ pending: [{ ...T, version: "1.1", label: "Acepto la versión 1.1." }] });
      return json({ code: "terms_version_changed" }, 409);
    };
    renderGate();
    await screen.findByRole("heading", { name: "Antes de continuar" });
    checkAll();
    fireEvent.click(accept());
    expect(await screen.findByRole("alert")).toHaveTextContent("El texto cambió. Revisa la nueva versión.");
    expect(screen.getByRole("checkbox", { name: "Acepto la versión 1.1." })).not.toBeChecked();
  });

  it("al cargar con pendientes la ruta nunca llega a montarse; si aparecen a mitad de sesión se oculta sin desmontarla", async () => {
    const mounts = vi.fn();
    function Route() {
      useEffect(() => {
        mounts();
      }, []);
      const { refreshSession, reloadLegal } = useAuth();
      return (
        <>
          <input aria-label="borrador" />
          <button onClick={() => void reloadLegal()}>releer</button>
          <span data-testid="x">{String(!!refreshSession)}</span>
        </>
      );
    }
    const ui = () => (
      <MemoryRouter>
        <AuthProvider>
          <LegalGate>
            <Route />
          </LegalGate>
        </AuthProvider>
      </MemoryRouter>
    );
    const first = render(ui());
    await screen.findByRole("heading", { name: "Antes de continuar" });
    expect(mounts).not.toHaveBeenCalled();
    first.unmount();
    sessionLegal = legalOf({ pending: [] });
    render(ui());
    fireEvent.change(await screen.findByLabelText("borrador"), { target: { value: "texto" } });
    sessionLegal = legalOf({ pending: [D] });
    fireEvent.click(screen.getByRole("button", { name: "releer" }));
    await screen.findByRole("heading", { name: "Antes de continuar" });
    expect(screen.getByLabelText("borrador")).toHaveValue("texto");
    expect(screen.getByLabelText("borrador").closest("[inert]")).not.toBeNull();
    expect(mounts).toHaveBeenCalledTimes(1);
  });

  it("quien no acepta puede cerrar sesión y pedir la baja o una copia desde la compuerta", async () => {
    renderGate();
    await screen.findByRole("heading", { name: "Antes de continuar" });
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeEnabled();
    expect(screen.getByTestId("legal-decline")).toHaveTextContent("Si no aceptas, cierra sesión");
    fireEvent.click(screen.getByRole("button", { name: "Tus datos: eliminar tu cuenta o pedir una copia" }));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar mi cuenta" }));
    expect(screen.getByRole("link", { name: "Abrir correo" }).getAttribute("href")).toMatch(/^mailto:team@cloudvalley\.vc\?subject=/);
    expect(bodies).toHaveLength(0);
  });

  it("una cuenta sin organización puede no aceptar la invitación, suprimir su correo y salir", async () => {
    vi.stubGlobal("location", { ...window.location, assign: vi.fn() });
    post = () => json({ ok: true, rejected_invitations: 1, suppressed: true });
    renderGate();
    fireEvent.click(await screen.findByRole("button", { name: "No acepto la invitación" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "No volver a escribirme" }));
    fireEvent.click(screen.getByRole("button", { name: "Rechazar y salir" }));
    await waitFor(() => expect(window.location.assign).toHaveBeenCalledWith("/login"));
    expect(bodies[0]).toEqual({ action: "reject", suppress: true, screen: "legal_gate" });
  });

  it("ante 409 reject_not_allowed oculta el botón y lo explica", async () => {
    post = () => json({ code: "reject_not_allowed" }, 409);
    renderGate();
    fireEvent.click(await screen.findByRole("button", { name: "No acepto la invitación" }));
    fireEvent.click(screen.getByRole("button", { name: "Rechazar y salir" }));
    expect(await screen.findByText(/no se puede rechazar desde aquí/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "No acepto la invitación" })).toBeNull();
  });

  it("401 lleva a /login", async () => {
    post = () => json({}, 401);
    renderGate();
    await screen.findByRole("heading", { name: "Antes de continuar" });
    checkAll();
    fireEvent.click(accept());
    await waitFor(() => expect(nav.redirectToLogin).toHaveBeenCalled());
  });

  it.each([
    ["campo ausente (backend anterior)", undefined],
    ["null", null],
    ["modo off", { mode: "off", pending: [] }],
    ["published", legalOf({ mode: "published", pending: [] })],
  ])("sin pantalla: %s", async (_n, value) => {
    sessionLegal = value;
    renderGate();
    expect(await screen.findByText("contenido de la ruta")).toBeInTheDocument();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole("heading", { name: "Antes de continuar" })).toBeNull();
  });
});

const formOf = (legal: PublicLegal, over: Partial<FormLegalState> = {}): FormLegalState => ({
  legal, checks: EMPTY_CHECKS, setChecks: () => {}, dpa: false, marketing: false, rejected: false, missing: false, payload: () => undefined, reload: () => {}, reject: () => {}, ...over,
});

describe("D122: 403 terms_acceptance_required", () => {
  it("relee el estado y muestra la compuerta", async () => {
    sessionLegal = legalOf({ pending: [] });
    renderGate();
    await screen.findByText("contenido de la ruta");
    sessionLegal = legalOf();
    act(() => void window.dispatchEvent(new CustomEvent(TERMS_REQUIRED_EVENT)));
    expect(await screen.findByRole("heading", { name: "Antes de continuar" })).toBeInTheDocument();
  });

  it("si el estado no llega, error con reintento y salida; el reintento abre la compuerta", async () => {
    sessionLegal = null;
    renderGate();
    await screen.findByText("contenido de la ruta");
    act(() => void window.dispatchEvent(new CustomEvent(TERMS_REQUIRED_EVENT)));
    expect(await screen.findByRole("heading", { name: "No pudimos cargar las condiciones" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeInTheDocument();
    sessionLegal = legalOf();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("heading", { name: "Antes de continuar" })).toBeInTheDocument();
  });

  it("el guardia de fetch emite el evento ante ese 403 y no ante otro", async () => {
    const heard = vi.fn();
    window.addEventListener(TERMS_REQUIRED_EVENT, heard);
    let code = "otro";
    const target = { fetch: (async () => json({ code }, 403)) as typeof fetch };
    installReadOnlyFetchGuard(target);
    await target.fetch(`${API_BASE_URL}/x`, { method: "POST" });
    await new Promise((r) => setTimeout(r, 0));
    expect(heard).not.toHaveBeenCalled();
    code = "terms_acceptance_required";
    await target.fetch(`${API_BASE_URL}/x`, { method: "POST" });
    await waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    window.removeEventListener(TERMS_REQUIRED_EVENT, heard);
  });
});

describe("D122: 400 missing_required en un formulario", () => {
  it("señala cada casilla obligatoria sin marcar", () => {
    const l: PublicLegal = { kind: "active", mode: "required", terms: { version: "1.0", label: T.label }, privacy: {}, dpa: { version: "1.0", label: "Declaro actuar por {org}." }, marketingLabel: null };
    render(<FormLegalBlock form={formOf(l, { dpa: true, rejected: true })} orgName="Acme" />);
    expect(screen.getAllByText("Marca esta casilla para continuar.")).toHaveLength(2);
    expect(screen.getByRole("checkbox", { name: T.label })).toHaveAttribute("aria-invalid", "true");
  });

  it("si no se pudieron cargar las condiciones, error con reintento", () => {
    const reload = vi.fn();
    render(<FormLegalBlock form={formOf({ kind: "hidden" }, { rejected: true, reload })} />);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(reload).toHaveBeenCalled();
  });
});

describe("Formularios y enlaces legales", () => {
  const active: PublicLegal = { kind: "active", mode: "required", terms: { version: "1.0", label: T.label }, privacy: { version: "2.0" }, dpa: { version: "1.0", label: "Declaro actuar por {org}." }, marketingLabel: "Quiero recibir novedades." };

  it("exige las obligatorias y solo manda lo marcado; {org} se reemplaza", () => {
    expect(formLegalMissing(active, EMPTY_CHECKS, true)).toBe(true);
    expect(formLegalMissing(active, { terms: true, dpa: false, marketing: false }, false)).toBe(false);
    expect(formLegalPayload(active, { terms: true, dpa: true, marketing: false }, true, true)).toEqual({
      accepted: ["terms", "dpa"], versions: { terms: "1.0", dpa: "1.0", privacy: "2.0" }, marketing: false, locale: "es",
    });
    render(<FormLegalBlock form={formOf(active, { dpa: true })} orgName="Acme" />);
    expect(screen.getByRole("checkbox", { name: "Declaro actuar por Acme." })).not.toBeChecked();
  });

  it("sin correo verificado (registro y código de ingreso) no se ofrece ni se envía marketing; en la invitación del fondo sí", () => {
    const checks = { terms: true, dpa: true, marketing: true };
    expect(formLegalPayload(active, checks, false)).toEqual({ accepted: ["terms"], versions: { terms: "1.0", privacy: "2.0" }, locale: "es" });
    expect(formLegalPayload(active, checks, true, true)).toMatchObject({ marketing: true, accepted: ["terms", "dpa"] });
    // Enlace de registro de un fondo: acuerdo de tratamiento sí, marketing no.
    expect(formLegalPayload(active, checks, true)).not.toHaveProperty("marketing");
    const a = render(<FormLegalBlock form={formOf(active)} />);
    expect(screen.queryByRole("checkbox", { name: "Quiero recibir novedades." })).toBeNull();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    a.unmount();
    render(<FormLegalBlock form={formOf(active, { dpa: true, marketing: true })} orgName="" />);
    expect(screen.getByRole("checkbox", { name: "Quiero recibir novedades." })).not.toBeChecked();
  });

  it.each([{ kind: "hidden" }, { kind: "fallback" }] as PublicLegal[])("$kind no exige ni manda legal", (l) => {
    expect(formLegalMissing(l, EMPTY_CHECKS, true)).toBe(false);
    expect(formLegalPayload(l, EMPTY_CHECKS, true)).toBeUndefined();
  });

  it("enlaces: off no muestra nada; 503 usa las URL iniciales", async () => {
    vi.mocked(fetch).mockImplementation(async () => json({ mode: "off" }));
    const a = render(<PublicLegalLinks />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole("link")).toBeNull();
    a.unmount();
    vi.mocked(fetch).mockImplementation(async () => json({ code: "temporarily_unavailable" }, 503));
    render(<PublicLegalLinks />);
    expect(await screen.findByRole("link", { name: "Términos y condiciones" })).toHaveAttribute("href", "https://www.cloudvalley.vc/legal-detail/terms-conditions");
  });
});
