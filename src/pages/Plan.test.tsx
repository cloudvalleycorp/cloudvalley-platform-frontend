import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Plan from "@/pages/Plan";
import { PremiumLockedNotice } from "@/components/PremiumLockedNotice";
import type { MyPlan } from "@/lib/plans";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/WrongRoleScreen", () => ({ WrongRoleScreen: ({ area }: { area: string }) => <p>sin acceso {area}</p> }));

const basePlan: MyPlan = { tier: "basic", sheets_ai: false, payer: "none", payer_fund_name: null, valid_until: null, state: "active", can_manage: true };
const fetchMock = vi.fn();

function mockPlan(plan: Partial<MyPlan> | { status: number }) {
  fetchMock.mockImplementation(async () =>
    "status" in plan
      ? { ok: false, status: plan.status, json: async () => ({}) }
      : { ok: true, status: 200, json: async () => ({ plan: { ...basePlan, ...plan } }) },
  );
}

function LocationProbe() {
  const l = useLocation();
  return <p data-testid="loc">{`${l.pathname}${l.search}`}</p>;
}

const renderPlan = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/plan"]}>
        <LocationProbe />
        <Routes>
          <Route path="/plan" element={<Plan />} />
          <Route path="/login" element={<p>login</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  auth.v = { user: { id: "u1" }, loading: false, role: "user", company_name: "Maritos" };
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("Tu plan: acceso", () => {
  it("tiene un solo h1 con el título 'Tu plan'", async () => {
    mockPlan({});
    renderPlan();
    await screen.findByText("Incluye Data Room, Reporting, Roadmap, Asistente y carga manual.");
    const h1 = screen.getAllByRole("heading", { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0]).toHaveTextContent("Tu plan");
  });

  it.each(["investor", "admin"])("un %s ve la pantalla de sin acceso y no pide el plan", (role) => {
    auth.v = { ...auth.v, role };
    renderPlan();
    expect(screen.getByText("sin acceso startup")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sin sesión va a login conservando /plan en ?next=", async () => {
    auth.v = { user: null, loading: false, role: null };
    renderPlan();
    await screen.findByText("login");
    expect(screen.getByTestId("loc")).toHaveTextContent("/login?next=%2Fplan");
  });

  it("pide el plan con la cookie de sesión a get-plan", async () => {
    mockPlan({});
    renderPlan();
    await screen.findByText("Tu plan: Basic");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/get-plan$/);
    expect(init).toMatchObject({ credentials: "include" });
  });
});

describe("Tu plan: contenido por estado", () => {
  it("Basic sin pagador: lista lo incluido, 'Qué suma Premium' sin precios ni compra", async () => {
    mockPlan({});
    renderPlan();
    await screen.findByText("Tu plan: Basic");
    expect(screen.getByText("Lectura de planillas y archivos, disponible por acuerdo con el equipo.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Qué suma Premium" })).toBeInTheDocument();
    expect(screen.queryByText(/comprar|subir de plan|\$|USD|precio/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /comprar|subir/i })).not.toBeInTheDocument();
  });

  it("la tabla de funciones tiene caption y encabezados con scope, y lo incluido es texto", async () => {
    mockPlan({});
    renderPlan();
    await screen.findByText("Tu plan: Basic");
    const table = screen.getByRole("table", { name: "Funciones de cada plan" });
    const head = within(table).getAllByRole("columnheader");
    expect(head.map((h) => h.getAttribute("scope"))).toEqual(["col", "col", "col"]);
    const row = within(table).getByRole("row", { name: /Lectura de planillas y archivos/ });
    expect(row).toHaveTextContent("No incluido");
    expect(row).toHaveTextContent("Incluido");
  });

  it("Basic cubierto por un fondo: nombra al fondo, nunca montos, y no sugiere pedirle Premium", async () => {
    mockPlan({ payer: "fund", payer_fund_name: "Fondo Norte" });
    renderPlan();
    await screen.findByText(/Fondo Norte cubre tu plan Basic/);
    expect(screen.queryByText(/pedile.*fondo|pedirle/i)).not.toBeInTheDocument();
  });

  it("Premium cubierto por el fondo: nombra al fondo y no ofrece contacto de compra", async () => {
    mockPlan({ tier: "premium", sheets_ai: true, payer: "fund", payer_fund_name: "Fondo Norte", valid_until: "2027-03-31" });
    renderPlan();
    await screen.findByText("Tu plan: Premium");
    expect(screen.getByText(/Cubierto por Fondo Norte\. Vigente hasta el 31 de marzo de 2027\./)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Qué suma Premium" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Hablar con el equipo/ })).not.toBeInTheDocument();
  });

  it("Premium propio: vigencia en texto", async () => {
    mockPlan({ tier: "premium", sheets_ai: true, payer: "startup", valid_until: "2027-01-15" });
    renderPlan();
    await screen.findByText("Tu plan: Premium");
    expect(screen.getByRole("table", { name: "Resumen de tu plan" })).toHaveTextContent("Hasta el 15 de enero de 2027");
  });

  it("acceso liberado por vencer: aviso con fecha y qué se conserva, sin urgencia", async () => {
    mockPlan({ tier: "premium", sheets_ai: true, payer: "granted", valid_until: "2026-11-20", state: "expiring" });
    renderPlan();
    await screen.findByText("Tu plan: Premium (acceso liberado)");
    const notice = screen.getByText(/Tu acceso liberado vence el 20 de noviembre de 2026/);
    expect(notice).toHaveTextContent("seguís viendo y exportando todo lo que cargaste; solo se pausa la carga nueva con IA.");
    expect(notice).toHaveAttribute("role", "status");
    expect(screen.getByRole("table", { name: "Resumen de tu plan" })).toHaveTextContent("Por vencer");
    expect(screen.queryByText(/última|ahora mismo|días restantes|!/i)).not.toBeInTheDocument();
  });

  it("vencido: texto literal y el contacto para volver a cargar con IA", async () => {
    mockPlan({ tier: "basic", payer: "none", valid_until: "2026-10-31", state: "expired" });
    renderPlan();
    await screen.findByText(/Tu Premium venció el 31 de octubre de 2026\. Seguís viendo y exportando todo lo que cargaste\. Para volver a cargar con IA, hablá con el equipo\./);
    expect(screen.getByText("Tu plan: Basic")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Resumen de tu plan" })).toHaveTextContent("Vencido");
  });

  it("falla de verificación: texto literal, no afirma bloqueo y permite reintentar", async () => {
    mockPlan({ tier: null, state: "check_failed" });
    renderPlan();
    await screen.findByText("No pudimos verificar tu plan ahora. Reintentá en un momento.");
    expect(screen.queryByText(/premium venció|no incluido/i)).not.toBeInTheDocument();
    fetchMock.mockClear();
    mockPlan({});
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await screen.findByText("Tu plan: Basic");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("Tu plan: contacto por rol", () => {
  it("el dueño ve el botón con mailto y asunto prefijado, y la dirección siempre visible", async () => {
    mockPlan({ can_manage: true });
    renderPlan();
    const link = await screen.findByRole("link", { name: /Hablar con el equipo/ });
    expect(link).toHaveAttribute("href", `mailto:team@cloudvalley.vc?subject=${encodeURIComponent("Tu plan: Maritos")}`);
    expect(screen.getByText("team@cloudvalley.vc")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copiar dirección/ })).toBeInTheDocument();
  });

  it("el miembro ve el plan en lectura, 'lo gestiona el dueño' y ningún botón de contacto", async () => {
    mockPlan({ can_manage: false });
    renderPlan();
    await screen.findByText("Lo gestiona el dueño de tu startup.");
    expect(screen.queryByRole("link", { name: /Hablar con el equipo/ })).not.toBeInTheDocument();
    expect(screen.getByText("team@cloudvalley.vc")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Copiar dirección/ })).toBeInTheDocument();
  });

  it("'Copiar dirección' copia y avisa con role=status", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    mockPlan({});
    renderPlan();
    fireEvent.click(await screen.findByRole("button", { name: /Copiar dirección/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("team@cloudvalley.vc"));
    expect(await screen.findByText("Dirección copiada.")).toHaveAttribute("role", "status");
  });
});

describe("Tu plan: carga, error y sin permiso", () => {
  it("muestra un estado de carga mientras pide el plan", () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));
    renderPlan();
    expect(screen.getByRole("status", { name: "Cargando…" })).toBeInTheDocument();
  });

  it("un error del servidor muestra el aviso con Reintentar y no inventa un plan", async () => {
    mockPlan({ status: 500 });
    renderPlan();
    // El hook reintenta una vez ante un 5xx (retryUnlessClientError), con la espera por defecto de TanStack Query.
    expect(await screen.findByRole("alert", {}, { timeout: 4000 })).toHaveTextContent("No pudimos cargar tu plan.");
    expect(screen.queryByText("Tu plan: Basic")).not.toBeInTheDocument();
    mockPlan({});
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await screen.findByText("Tu plan: Basic");
  });

  it("un 403 explica quién puede verlo", async () => {
    mockPlan({ status: 403 });
    renderPlan();
    expect(await screen.findByRole("alert")).toHaveTextContent("Solo las personas de una startup pueden ver su plan.");
  });

  it("un 401 lleva a login conservando /plan", async () => {
    mockPlan({ status: 401 });
    renderPlan();
    await screen.findByText("login");
    expect(screen.getByTestId("loc")).toHaveTextContent("/login?next=%2Fplan");
  });
});

describe("PremiumLockedNotice", () => {
  it("dice que se activa con el equipo, sin 'subir de plan', y enlaza a /plan", () => {
    render(
      <MemoryRouter>
        <PremiumLockedNotice />
      </MemoryRouter>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Esta función es premium y se activa con el equipo de CloudValley.");
    expect(screen.getByRole("status")).not.toHaveTextContent(/subir de plan/i);
    expect(screen.getByRole("link", { name: "Ver tu plan" })).toHaveAttribute("href", "/plan");
  });
});
