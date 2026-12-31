import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FundOwnerOnboarding } from "@/components/onboarding/FundOwnerOnboarding";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const nav = vi.hoisted(() => ({ redirectToLogin: vi.fn() }));
const refreshSession = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/lib/navigation", async (orig) => ({ ...(await orig<typeof import("@/lib/navigation")>()), redirectToLogin: nav.redirectToLogin }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
type Call = { url: string; method: string; body: Record<string, unknown> | null };
let calls: Call[];
let profile: Record<string, unknown>;
let requirements: unknown[];
let fundPlan: Record<string, unknown> | null;
let patch: (body: Record<string, unknown>) => Response;

const baseProfile = { type: "fund", id: "f1", name: "Fondo Norte", is_owner: true, vertical: null, website_url: null, linkedin_url: null, description: null, logo_url: null, updated_at: "2026-11-01T10:00:00+00:00" };
const activePlan = { plan: "basic", plan_valid_until: "2027-06-30", state: "active", connection_cap: 10, connected_count: 3, reserved_invites_count: 1, occupied: 4, available: 6, can_manage: true, invitations_enabled: true };

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}
const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <Where />
        <Routes>
          <Route path="/onboarding" element={<FundOwnerOnboarding />} />
          <Route path="/overview" element={<div>overview</div>} />
          <Route path="/" element={<div>inicio</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
const patches = () => calls.filter((c) => c.method === "PATCH" && c.url.includes("manage-funds"));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  calls = [];
  profile = { ...baseProfile };
  requirements = [];
  fundPlan = activePlan;
  patch = () => json({});
  auth.v = { user: { id: "u1" }, loading: false, role: "investor", fund_id: "f1", is_owner: true, fund_name: "Fondo Norte", full_name: "Ana", user_id: "u1", email: "a@b.c", refreshSession };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null });
    if (method === "PATCH" && url.includes("manage-funds")) {
      const body = calls[calls.length - 1].body as Record<string, unknown>;
      // Igual que el servidor (rama del dueño): sin `name` rechaza el PATCH.
      if (!body.fund_id || !String(body.name ?? "").trim()) return json({ error: "fund_id y name son requeridos" }, 400);
      return patch(body);
    }
    if (method === "PATCH") return json({});
    if (url.includes("get-my-organization")) return json(profile);
    if (url.includes("list-metric-requirements")) return json({ requirements });
    if (url.includes("get-plan")) return json(fundPlan ? { fund_plan: fundPlan } : {});
    if (url.includes("manage-fund-seats")) return json({ quota: { total: 5, used: 2, free: 3 }, min_months: 3, startups: [], next_cursor: null });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

describe("FundOwnerOnboarding: paso 1 (perfil con los campos reales)", () => {
  it("pide solo los campos que existen y no inventa tesis ni ticket", async () => {
    renderAt("/onboarding?step=1");
    expect(await screen.findByRole("heading", { name: "Completa el perfil de Fondo Norte" })).toBeInTheDocument();
    for (const l of ["Vertical", "Sitio web", "LinkedIn", "Descripción"]) expect(screen.getByLabelText(l)).toBeInTheDocument();
    expect(screen.getByLabelText("Subir logo")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/tesis|ticket|etapa objetivo/i);
  });

  it("guarda solo lo escrito con la versión del perfil y sigue al paso 2 si no hay requisitos", async () => {
    renderAt("/onboarding?step=1");
    fireEvent.change(await screen.findByLabelText("Vertical"), { target: { value: "Fintech" } });
    fireEvent.change(screen.getByLabelText("Descripción"), { target: { value: "Invertimos en pre-seed" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar y seguir" }));
    expect(await screen.findByText("Paso 2 de 3")).toBeInTheDocument();
    expect(patches()).toHaveLength(1);
    expect(patches()[0].body).toEqual({ fund_id: "f1", name: "Fondo Norte", vertical: "Fintech", description: "Invertimos en pre-seed", expected_updated_at: "2026-11-01T10:00:00+00:00" });
  });

  it("si el perfil no trae nombre usa el de la sesión", async () => {
    profile = { ...baseProfile, name: null };
    renderAt("/onboarding?step=1");
    fireEvent.change(await screen.findByLabelText("Vertical"), { target: { value: "Fintech" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar y seguir" }));
    expect(await screen.findByText("Paso 2 de 3")).toBeInTheDocument();
    expect(patches()[0].body).toMatchObject({ name: "Fondo Norte" });
  });

  it("sin nombre del fondo no llama al servidor y dice qué hacer", async () => {
    profile = { ...baseProfile, name: "" };
    auth.v = { ...auth.v, fund_name: null };
    renderAt("/onboarding?step=1");
    fireEvent.change(await screen.findByLabelText("Vertical"), { target: { value: "Fintech" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar y seguir" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos leer el nombre de tu fondo. Recarga la página e inténtalo de nuevo.");
    expect(patches()).toHaveLength(0);
    expect(screen.getByText("Paso 1 de 3")).toBeInTheDocument();
  });

  it("con requisitos ya definidos, salta del paso 1 al 3", async () => {
    requirements = [{ requirement_id: "r1" }];
    renderAt("/onboarding?step=1");
    fireEvent.change(await screen.findByLabelText("Vertical"), { target: { value: "Fintech" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar y seguir" }));
    expect(await screen.findByText("Paso 3 de 3")).toBeInTheDocument();
  });

  it("un cambio ajeno (409) se explica y no avanza", async () => {
    patch = () => json({ error: "El perfil cambió", code: "profile_changed" }, 409);
    renderAt("/onboarding?step=1");
    fireEvent.change(await screen.findByLabelText("Vertical"), { target: { value: "Fintech" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar y seguir" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("El perfil del fondo cambió mientras lo editabas");
    expect(screen.getByText("Paso 1 de 3")).toBeInTheDocument();
  });

  it("el error de validación del servidor se muestra tal cual", async () => {
    patch = () => json({ error: "website_url no es una URL válida" }, 400);
    renderAt("/onboarding?step=1");
    fireEvent.change(await screen.findByLabelText("Sitio web"), { target: { value: "no es una url" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar y seguir" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("website_url no es una URL válida");
  });

  it("sesión vencida (401) lleva a login y no declara éxito", async () => {
    patch = () => json({ error: "No autenticado" }, 401);
    renderAt("/onboarding?step=1");
    fireEvent.change(await screen.findByLabelText("Vertical"), { target: { value: "Fintech" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar y seguir" }));
    await waitFor(() => expect(nav.redirectToLogin).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Paso 1 de 3")).toBeInTheDocument();
  });

  it("'Completar después' lo recuerda por fondo y lleva al inicio del fondo", async () => {
    renderAt("/onboarding?step=1");
    fireEvent.click(await screen.findByRole("button", { name: "Completar después" }));
    expect(await screen.findByText("overview")).toBeInTheDocument();
    expect(localStorage.getItem("cv_onboarding_skipped_fund:f1")).toBe("1");
    expect(localStorage.getItem("cv_onboarding_skipped:f1")).toBeNull();
  });

  it("D128: no vuelve a pedir el nombre de la persona ni escribe la cuenta", async () => {
    renderAt("/onboarding?step=1");
    fireEvent.change(await screen.findByLabelText("Vertical"), { target: { value: "Fintech" } });
    expect(screen.queryByLabelText(/Tu nombre|Nombre y apellido/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Guardar y seguir" }));
    await screen.findByText("Paso 2 de 3");
    expect(calls.some((c) => c.method === "PATCH" && c.url.includes("manage-users"))).toBe(false);
  });
});

describe("FundOwnerOnboarding: retomar y omitir por paso", () => {
  it("sin ?step= y con el perfil completo salta al paso 2", async () => {
    profile = { ...baseProfile, vertical: "Fintech", description: "Hola" };
    renderAt("/onboarding");
    expect(await screen.findByText("Paso 2 de 3")).toBeInTheDocument();
  });

  it("sin ?step=, con perfil y requisitos completos sale al inicio", async () => {
    profile = { ...baseProfile, vertical: "Fintech", description: "Hola" };
    requirements = [{ requirement_id: "r1" }];
    renderAt("/onboarding");
    expect(await screen.findByText("overview")).toBeInTheDocument();
  });

  it("sin ?step= y con el perfil incompleto empieza en el 1", async () => {
    renderAt("/onboarding");
    expect(await screen.findByText("Paso 1 de 3")).toBeInTheDocument();
  });

  it("con ?step=1 retoma ahí aunque todo esté completo", async () => {
    profile = { ...baseProfile, vertical: "Fintech", description: "Hola" };
    requirements = [{ requirement_id: "r1" }];
    renderAt("/onboarding?step=1");
    expect(await screen.findByText("Paso 1 de 3")).toBeInTheDocument();
    expect(screen.getByLabelText("Vertical")).toHaveValue("Fintech");
  });

  it("un miembro del fondo no pasa por el alta del dueño", async () => {
    auth.v = { ...auth.v, is_owner: false };
    renderAt("/onboarding?step=1");
    expect(await screen.findByText("inicio")).toBeInTheDocument();
    expect(calls.filter((c) => c.url.includes("get-my-organization"))).toHaveLength(0);
  });

  it("si los requisitos no cargan no sale del onboarding ni los da por inexistentes, y deja reintentar", async () => {
    profile = { ...baseProfile, vertical: "Fintech", description: "Hola" };
    requirements = [{ requirement_id: "r1" }];
    let failing = true;
    const base = (vi.mocked(globalThis.fetch).getMockImplementation() as (u: unknown, i?: RequestInit) => Promise<Response>);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) =>
      String(u).includes("list-metric-requirements") && failing ? json({ error: "x" }, 503) : base(u, init));
    renderAt("/onboarding");
    expect(await screen.findByText(/No pudimos cargar los requisitos de tu fondo/, undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText("overview")).not.toBeInTheDocument();
    expect(screen.queryByText("Paso 2 de 3")).not.toBeInTheDocument();
    failing = false;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("overview")).toBeInTheDocument();
  });

  it("con el requisito en error, el perfil completo ofrece Ir al inicio y sale en un clic", async () => {
    profile = { ...baseProfile, vertical: "Fintech", description: "Hola" };
    const base = (vi.mocked(globalThis.fetch).getMockImplementation() as (u: unknown, i?: RequestInit) => Promise<Response>);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) =>
      String(u).includes("list-metric-requirements") ? json({ error: "x" }, 503) : base(u, init));
    renderAt("/onboarding");
    await screen.findByText(/No pudimos cargar los requisitos de tu fondo/, undefined, { timeout: 4000 });
    const box = screen.getByTestId("onboarding-load-error");
    expect(box).toHaveClass("space-y-6");
    expect(within(box).getByRole("button", { name: "Ir al inicio" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ir al inicio" }));
    expect(await screen.findByText("overview")).toBeInTheDocument();
  });

  it("con el perfil vacío y los requisitos en 503 muestra el paso 1 y deja salir al Resumen en un clic", async () => {
    const base = (vi.mocked(globalThis.fetch).getMockImplementation() as (u: unknown, i?: RequestInit) => Promise<Response>);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) =>
      String(u).includes("list-metric-requirements") ? json({ error: "x" }, 503) : base(u, init));
    renderAt("/onboarding");
    expect(await screen.findByText("Paso 1 de 3", undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText(/No pudimos cargar los requisitos/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Completar después" }));
    expect(await screen.findByText("overview")).toBeInTheDocument();
  });

  it("si el perfil no se puede leer, el aviso también deja salir con Ir al inicio", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json({ error: "x" }, 503));
    renderAt("/onboarding");
    const leave = await screen.findByRole("button", { name: "Ir al inicio" }, { timeout: 4000 });
    expect(screen.getByTestId("onboarding-load-error")).toHaveClass("space-y-6");
    fireEvent.click(leave);
    expect(await screen.findByText("overview")).toBeInTheDocument();
  });

  it("un error al leer el perfil ofrece reintentar y no muestra un formulario vacío", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json({ error: "x" }, 503));
    renderAt("/onboarding?step=1");
    expect(await screen.findByRole("button", { name: "Reintentar" }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByLabelText("Vertical")).toBeNull();
  });
});

describe("FundOwnerOnboarding: paso 2 (criterios)", () => {
  it("lleva a /requisitos con 'Definir requisitos' u 'Omitir'", async () => {
    renderAt("/onboarding?step=2");
    expect(await screen.findByRole("link", { name: "Definir requisitos" })).toHaveAttribute("href", "/requisitos");
    fireEvent.click(screen.getByRole("button", { name: "Omitir" }));
    expect(await screen.findByText("Paso 3 de 3")).toBeInTheDocument();
  });
});

describe("FundOwnerOnboarding: paso 3 (conectar startups)", () => {
  it("con plan muestra 'N de M', los seats y las vías reales, y nombra las secciones del rol", async () => {
    renderAt("/onboarding?step=3");
    const ways = await screen.findByTestId("fund-connect-ways");
    expect(ways).toHaveTextContent("3 de 10.");
    expect(await screen.findByText("2 de 5 coberturas Premium usadas. Quedan 3.")).toBeInTheDocument();
    expect(ways).toHaveTextContent("Invita a una startup por correo.");
    expect(screen.getByRole("link", { name: "Ir a Conexiones" })).toHaveAttribute("href", "/conexiones");
    for (const l of ["Resumen", "Portfolio", "Tareas", "Requisitos", "Tu plan"]) expect(screen.getByRole("link", { name: l })).toBeInTheDocument();
  });

  it("con el cupo lleno explica por qué no se puede conectar y qué pasa con una invitación", async () => {
    fundPlan = { ...activePlan, connected_count: 10, reserved_invites_count: 0, occupied: 10, available: 0 };
    renderAt("/onboarding?step=3");
    const ways = await screen.findByTestId("fund-connect-ways");
    expect(ways).toHaveTextContent("Llegaste al máximo de startups conectadas de tu plan.");
    expect(ways).toHaveTextContent("Puedes invitar ahora, pero no podrán aceptar hasta que haya un lugar disponible.");
  });

  it("con cupo libre no muestra la explicación de cupo lleno", async () => {
    renderAt("/onboarding?step=3");
    const ways = await screen.findByTestId("fund-connect-ways");
    expect(ways).not.toHaveTextContent("Llegaste al máximo");
  });

  it("sin invitaciones activas no ofrece invitar por correo", async () => {
    fundPlan = { ...activePlan, invitations_enabled: false };
    renderAt("/onboarding?step=3");
    const ways = await screen.findByTestId("fund-connect-ways");
    expect(ways).not.toHaveTextContent("por correo");
  });

  it("sin plan: 'pendiente de plan', sin acciones de conectar y con el correo del equipo con el nombre del fondo", async () => {
    fundPlan = { plan: null, plan_valid_until: null, state: "not_configured", connection_cap: null, connected_count: 0, can_manage: true };
    renderAt("/onboarding?step=3");
    const pending = await screen.findByTestId("fund-plan-pending");
    expect(pending).toHaveTextContent("Tu fondo está pendiente de plan");
    expect(screen.queryByRole("link", { name: "Ir a Conexiones" })).toBeNull();
    expect(screen.queryByTestId("fund-connect-ways")).toBeNull();
    expect(within(pending).getByRole("link", { name: /Escribir al equipo/ })).toHaveAttribute(
      "href",
      `mailto:team@cloudvalley.vc?subject=${encodeURIComponent("Fondo pendiente de plan: Fondo Norte")}`,
    );
    expect(document.body.textContent).not.toMatch(/gratis|USD|\$/i);
  });

  it("plan vencido: explica la causa y no ofrece acciones", async () => {
    fundPlan = { ...activePlan, state: "expired", plan_valid_until: "2026-10-31" };
    renderAt("/onboarding?step=3");
    expect(await screen.findByTestId("fund-plan-expired")).toHaveTextContent("Tu plan venció el 31 de octubre de 2026");
    expect(screen.queryByRole("link", { name: "Ir a Conexiones" })).toBeNull();
  });

  it("si el plan no carga, lo dice y deja reintentar sin afirmar nada", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => (String(u).includes("get-my-organization") ? json(profile) : json({ error: "x" }, 503)));
    renderAt("/onboarding?step=3");
    expect(await screen.findByRole("button", { name: "Reintentar" }, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByTestId("fund-connect-ways")).toBeNull();
    expect(screen.queryByTestId("fund-plan-pending")).toBeNull();
  });

  it("A5: 'Ir al inicio' sin ?next lleva a /overview", async () => {
    renderAt("/onboarding?step=3");
    fireEvent.click(await screen.findByRole("button", { name: "Ir al inicio" }));
    expect(await screen.findByText("overview")).toBeInTheDocument();
    expect(screen.getByTestId("where").textContent).toBe("/overview");
  });

  it("al mostrarse al dueño marca el onboarding como visto, sin pulsar ningún botón", async () => {
    renderAt("/onboarding?step=2");
    await screen.findByText("Paso 2 de 3");
    expect(localStorage.getItem("cv_onboarding_skipped_fund:f1")).toBe("1");
  });

  it("'Ir al inicio' respeta ?next= interno y recuerda la salida para no rebotar al onboarding", async () => {
    renderAt("/onboarding?step=3&next=%2Foverview");
    fireEvent.click(await screen.findByRole("button", { name: "Ir al inicio" }));
    expect(await screen.findByText("overview")).toBeInTheDocument();
    expect(localStorage.getItem("cv_onboarding_skipped_fund:f1")).toBe("1");
  });
});
