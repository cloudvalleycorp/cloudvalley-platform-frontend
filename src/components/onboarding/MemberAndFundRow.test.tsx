import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemberWelcomeCard } from "@/components/onboarding/MemberWelcomeCard";
import { FundOnboardingRow } from "@/components/onboarding/FundOnboardingRow";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const nav = vi.hoisted(() => ({ redirectToLogin: vi.fn() }));
const refreshSession = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/lib/navigation", async (orig) => ({ ...(await orig<typeof import("@/lib/navigation")>()), redirectToLogin: nav.redirectToLogin }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let patch: () => Response;
let profile: Record<string, unknown>;
const fetchSpy = () => globalThis.fetch as unknown as ReturnType<typeof vi.fn>;

const wrap = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  patch = () => json({});
  profile = { type: "fund", id: "f1", name: "Fondo Norte", is_owner: true, vertical: null, description: null, updated_at: "x" };
  auth.v = { role: "user", company_id: "c1", is_owner: false, full_name: null, user_id: "u9", refreshSession };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    if (init?.method === "PATCH") return patch();
    if (String(u).includes("get-my-organization")) return json(profile);
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

describe("MemberWelcomeCard", () => {
  it("founder miembro sin nombre: lista lo que ve y lo que es del dueño, sin inventar permisos", () => {
    wrap(<MemberWelcomeCard kind="startup" />);
    for (const l of ["Dashboard", "Tareas", "Métricas", "Reporting", "Data Room", "Tu plan"]) expect(screen.getByRole("link", { name: l })).toBeInTheDocument();
    expect(screen.getByText(/Gestionar miembros, regenerar el código, cambiar el perfil de la startup y solicitar conexiones son acciones del dueño/)).toBeInTheDocument();
    expect(screen.getByText(/El servidor valida cada acción según tus permisos/)).toBeInTheDocument();
    expect(screen.getByText("Esto no bloquea nada: puedes seguir usando CloudValley ahora.")).toBeInTheDocument();
  });

  it("investor miembro: sus secciones reales y sus límites", () => {
    auth.v = { role: "investor", fund_id: "f1", is_owner: false, full_name: null, user_id: "u9", refreshSession };
    wrap(<MemberWelcomeCard kind="fund" />);
    for (const l of ["Overview", "Portfolio", "Tareas", "Requisitos", "Tu plan"]) expect(screen.getByRole("link", { name: l })).toBeInTheDocument();
    expect(screen.getByText(/Invitar startups, asignar cobertura Premium y solicitar conexiones son acciones del dueño/)).toBeInTheDocument();
  });

  it("se omite si el nombre ya está cargado y para el dueño", () => {
    auth.v = { ...auth.v, full_name: "Ana" };
    const { unmount } = wrap(<MemberWelcomeCard kind="startup" />);
    expect(screen.queryByText(/Bienvenido al equipo/)).toBeNull();
    unmount();
    auth.v = { ...auth.v, full_name: null, is_owner: true };
    wrap(<MemberWelcomeCard kind="startup" />);
    expect(screen.queryByText(/Bienvenido al equipo/)).toBeNull();
  });

  it("guardar el nombre usa manage-users y refresca la sesión", async () => {
    wrap(<MemberWelcomeCard kind="startup" />);
    fireEvent.change(screen.getByLabelText("Tu nombre"), { target: { value: "Luz" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar nombre" }));
    await waitFor(() => expect(refreshSession).toHaveBeenCalled());
    const [url, init] = fetchSpy().mock.calls[0];
    expect(String(url)).toContain("manage-users");
    expect(JSON.parse(String(init.body))).toEqual({ user_id: "u9", full_name: "Luz" });
  });

  it("un fallo al guardar se muestra y la tarjeta sigue; 401 lleva a login", async () => {
    patch = () => json({ error: "x" }, 500);
    wrap(<MemberWelcomeCard kind="startup" />);
    fireEvent.change(screen.getByLabelText("Tu nombre"), { target: { value: "Luz" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar nombre" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos guardar tu nombre");
    expect(refreshSession).not.toHaveBeenCalled();
    patch = () => json({ error: "x" }, 401);
    fireEvent.click(screen.getByRole("button", { name: "Guardar nombre" }));
    await waitFor(() => expect(nav.redirectToLogin).toHaveBeenCalled());
  });

  it("'Descartar' la oculta y lo recuerda por persona", () => {
    const { unmount } = wrap(<MemberWelcomeCard kind="startup" />);
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(screen.queryByText(/Bienvenido al equipo/)).toBeNull();
    expect(localStorage.getItem("cv_member_welcome_dismissed:u9")).toBe("1");
    unmount();
    wrap(<MemberWelcomeCard kind="startup" />);
    expect(screen.queryByText(/Bienvenido al equipo/)).toBeNull();
  });
});

describe("FundOnboardingRow", () => {
  beforeEach(() => {
    auth.v = { role: "investor", fund_id: "f1", is_owner: true, fund_name: "Fondo Norte" };
  });

  it("el dueño con el perfil incompleto ve la fila que retoma el paso 1", async () => {
    wrap(<FundOnboardingRow />);
    expect(await screen.findByText("Completa el perfil de Fondo Norte")).toBeInTheDocument();
    expect(screen.getByText(/Faltan la vertical y la descripción/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Completar perfil" })).toHaveAttribute("href", "/onboarding?paso=1&next=%2Foverview");
  });

  it("móvil: la acción con borde visible va primero y el ícono usa el token del sistema (INV-38)", async () => {
    wrap(<FundOnboardingRow />);
    const link = await screen.findByRole("link", { name: "Completar perfil" });
    expect(link.className).toContain("order-1");
    expect(screen.getByRole("button", { name: "Ahora no" }).className).toContain("order-2");
    const svg = screen.getByLabelText("Perfil del fondo pendiente").querySelector("svg");
    expect(svg?.getAttribute("class")).toMatch(/icon/);
    expect(svg?.getAttribute("width")).toBe("24"); // sin size suelto: el tamaño lo da --icon-sm por CSS
  });

  it("con una sola cosa pendiente dice Falta, con dos dice Faltan", async () => {
    profile = { ...profile, vertical: "Fintech" };
    wrap(<FundOnboardingRow />);
    expect(await screen.findByText(/Falta la descripción\./)).toBeInTheDocument();
  });

  it("Ahora no la oculta y se recuerda al volver (INV-38)", async () => {
    const { unmount } = wrap(<FundOnboardingRow />);
    fireEvent.click(await screen.findByRole("button", { name: "Ahora no" }));
    expect(screen.queryByText("Completa el perfil de Fondo Norte")).toBeNull();
    unmount();
    wrap(<FundOnboardingRow />);
    await waitFor(() => expect(fetchSpy()).toHaveBeenCalled());
    expect(screen.queryByText("Completa el perfil de Fondo Norte")).toBeNull();
  });

  it("desaparece con el perfil completo", async () => {
    profile = { ...profile, vertical: "Fintech", description: "Hola" };
    wrap(<FundOnboardingRow />);
    await waitFor(() => expect(fetchSpy()).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("link", { name: "Completar perfil" })).toBeNull());
  });

  it("un miembro no la ve ni pide el perfil", () => {
    auth.v = { ...auth.v, is_owner: false };
    wrap(<FundOnboardingRow />);
    expect(screen.queryByRole("link", { name: "Completar perfil" })).toBeNull();
    expect(fetchSpy()).not.toHaveBeenCalled();
  });

  it("si el perfil no carga no afirma que falte nada", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json({ error: "x" }, 403));
    wrap(<FundOnboardingRow />);
    await waitFor(() => expect(fetchSpy()).toHaveBeenCalled());
    expect(screen.queryByRole("link", { name: "Completar perfil" })).toBeNull();
  });
});
