import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Plan from "@/pages/Plan";
import { PremiumLockedNotice } from "@/components/PremiumLockedNotice";
import { PLAN_INTEREST_EVENT, planInterestProperties } from "@/lib/planAnalytics";
import type { MyFundPlan, MyPlan } from "@/lib/plans";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const analytics = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@vercel/analytics", () => ({ track: analytics.track }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/WrongRoleScreen", () => ({ WrongRoleScreen: ({ area }: { area: string }) => <p>sin acceso {area}</p> }));

const basePlan: MyPlan = { tier: "basic", sheets_ai: false, payer: "none", payer_fund_name: null, valid_until: null, state: "active", can_manage: true };
const baseFundPlan: MyFundPlan = {
  plan: "basic", plan_valid_until: null, state: "active", connection_cap: 10, connected_count: 3, reserved_invites_count: 2, occupied: 5, available: 5, can_manage: true,
};
const fetchMock = vi.fn();

function mockPlan(plan: Partial<MyPlan> | { status: number }) {
  fetchMock.mockImplementation(async () =>
    "status" in plan
      ? { ok: false, status: plan.status, json: async () => ({}) }
      : { ok: true, status: 200, json: async () => ({ plan: { ...basePlan, ...plan } }) },
  );
}

function mockFundPlan(fp: Partial<MyFundPlan>) {
  fetchMock.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({ fund_plan: { ...baseFundPlan, ...fp } }) }));
}

function LocationProbe() {
  const l = useLocation();
  return <p data-testid="loc">{`${l.pathname}${l.search}`}</p>;
}

const renderPlan = (entry: string | { pathname: string; state?: unknown } = "/plan") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[entry]}>
        <LocationProbe />
        <Routes>
          <Route path="/plan" element={<Plan />} />
          <Route path="/login" element={<p>login</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

/** Abre todo lo plegado (detalle del plan y "Comparar planes") para revisar el texto completo de la página. */
function expandAll() {
  const detail = screen.queryByRole("button", { name: "Ver detalle del plan" });
  if (detail && detail.getAttribute("aria-expanded") === "false") fireEvent.click(detail);
  const compare = screen.queryByRole("button", { name: "Comparar planes" });
  if (compare && compare.getAttribute("aria-expanded") === "false") fireEvent.click(compare);
}

// Guardia de textos prohibidos en "Tu plan" (D90, D97, D101).
const FORBIDDEN: [string, RegExp][] = [
  ["precio en pesos o dólares", /\$|\bUSD\b/],
  ["precio", /precio/i],
  ["comprar", /comprar/i],
  ["subir de plan", /subir de plan/i],
  ["horas", /\bhoras?\b/i],
  ["porcentajes", /%/],
  ["guion largo", /—/],
  ["emoji", /\p{Extended_Pictographic}/u],
  ["exclamación", /[!¡]/],
  ["voseo", /\b(tenés|podés|querés|seguís|hablá|reintentá|probá|cargá|cargaste|usaste|escribí|escribinos|escribinós|pedile|pedí|mirá|revisá|subí|andá|sos|vos|contactanos|selecciónala)\b/i],
  ["promesas no verificadas", /gratis|sin cobro|ilimitad|sincroniz|google|entrena|disponible hoy|ya lee|cuenta regresiva|últim[oa]s? (lugares|cupos)/i],
];

// D104: toda la plataforma habla de tú, en todos los roles: no admite usted.
const NO_USTED = /\b(usted|ustedes|su|sus|suyo|suyos|suya|suyas)\b/i;
const NO_USTED_VERBOS = /\b(escriba|comuníquese|comunique|intente|reintente|solicite|recargue|revise|verifique|consulte|seleccione)\b/i;

function assertNoForbiddenText(audience: "startup" | "fund" = "startup") {
  expandAll();
  // "—" solo como celda "sin dato" de una tabla es una convención de UI permitida (CLAUDE.md), no un guion en el texto.
  const clone = document.body.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("td").forEach((td) => {
    if (td.textContent?.trim() === "—") td.remove();
  });
  // "Tu plan" es el nombre fijo de la entrada (D90); se excluye solo esa frase antes de buscar tuteo.
  const text = (clone.textContent ?? "").replace(/Tu plan/g, "");
  for (const [name, re] of FORBIDDEN) expect(text, `texto prohibido: ${name}`).not.toMatch(re);
  expect(text, `texto prohibido: usted (${audience})`).not.toMatch(NO_USTED);
  expect(text, `texto prohibido: formas de usted en verbos (${audience})`).not.toMatch(NO_USTED_VERBOS);
}

beforeEach(() => {
  auth.v = { user: { id: "u1" }, loading: false, role: "user", company_name: "Maritos", company_id: "c1", email: "m@x.com", fund_name: "Fondo Norte" };
  fetchMock.mockReset();
  analytics.track.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("Tu plan: acceso por rol", () => {
  it("tiene un solo h1 con el título 'Tu plan'", async () => {
    mockPlan({});
    renderPlan();
    await screen.findByText("Tu plan: Basic");
    const h1 = screen.getAllByRole("heading", { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0]).toHaveTextContent("Tu plan");
  });

  it("el admin ve la pantalla de sin acceso y no pide el plan", () => {
    auth.v = { ...auth.v, role: "admin" };
    renderPlan();
    expect(screen.getByText("sin acceso account")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("D101: el fondo ve su plan en /plan (y no la vista de la startup)", async () => {
    auth.v = { ...auth.v, role: "investor" };
    mockFundPlan({});
    renderPlan();
    expect(await screen.findByText("Tu plan está vigente.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tu plan");
    expect(screen.getByRole("heading", { name: "Plan de tu fondo" })).toBeInTheDocument();
    expect(screen.getByText("Cupos: 3 de 10, 2 reservados por invitaciones")).toBeInTheDocument();
    expect(screen.queryByText(/Hablar con el equipo sobre Premium|De cargar a mano/)).not.toBeInTheDocument();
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

describe("Tu plan de la startup: Basic con el bloque de Premium", () => {
  it("resumen compacto: el detalle del plan arranca plegado y se abre", async () => {
    mockPlan({});
    renderPlan();
    await screen.findByText("Tu plan: Basic");
    expect(screen.getByText("Incluye Data Room, Reporting, Roadmap, Asistente y carga manual.")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Resumen del plan" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver detalle del plan" }));
    const table = screen.getByRole("table", { name: "Resumen del plan" });
    expect(table).toHaveTextContent("Vigente");
    expect(table).toHaveTextContent("Sin vencimiento");
  });

  it("el bloque principal se titula por su valor y contrasta la carga manual con la lectura de planillas, en presente", async () => {
    mockPlan({});
    renderPlan();
    const hero = (await screen.findByRole("heading", { name: "De cargar a mano a que la plataforma lea tu planilla" })).closest("section")!;
    expect(within(hero).getByText("Así funciona la lectura de planillas con Premium, frente a la carga manual de hoy.")).toBeInTheDocument();
    expect(within(hero).getByRole("heading", { name: "Hoy, con carga manual" })).toBeInTheDocument();
    expect(within(hero).getByRole("heading", { name: "Con Premium" })).toBeInTheDocument();
    expect(within(hero).getByText("Sube la planilla que ya usas, en lugar de cargar cada período.")).toBeInTheDocument();
    expect(within(hero).getByText("La plataforma propone a qué métrica va cada dato.")).toBeInTheDocument();
    expect(within(hero).getByText("Tus números salen de las celdas de tu archivo; la IA no los calcula.")).toBeInTheDocument();
    expect(within(hero).getByText("El Asistente opera por ti: crea métricas, reportes y tareas, con los mismos permisos que tú.")).toBeInTheDocument();
    // La confirmación se dice una sola vez en la página (paso 4 de "Cómo funciona"); no se repite en el bloque ni en la ilustración.
    expect(screen.queryByText(/Nada se guarda sin su confirmación|Queda pendiente de su confirmación/)).not.toBeInTheDocument();
    expect(screen.getAllByText(/confirm/i)).toHaveLength(1);
    // La pieza visual está marcada como ilustración con datos de ejemplo.
    expect(within(hero).getByText("Ilustración con datos de ejemplo. No son tus datos.")).toBeInTheDocument();
    expect(within(hero).getByRole("table", { name: "Planilla de ejemplo con la columna Ventas marcada" })).toBeInTheDocument();
  });

  it("'Cómo funciona' es una lista ordenada de 4 pasos con el tope real de archivo", async () => {
    mockPlan({});
    renderPlan();
    const heading = await screen.findByRole("heading", { name: "Cómo funciona, con un ejemplo" });
    const list = heading.closest("section")!.querySelector("ol")!;
    const steps = within(list).getAllByRole("listitem");
    expect(steps).toHaveLength(4);
    expect(steps[0]).toHaveTextContent("Subes la planilla en formato .xlsx o .csv, de hasta 25 MB.");
    expect(steps[3]).toHaveTextContent("Confirmas, y recién entonces se guardan los datos.");
  });

  it("'Qué sigue siendo tuyo' y 'Qué queda igual en Basic' con 'Generar fórmulas'; la comparación arranca plegada", async () => {
    mockPlan({});
    renderPlan();
    expect(await screen.findByRole("heading", { name: "Qué sigue siendo tuyo" })).toBeInTheDocument();
    expect(screen.getByText("La carga manual sigue disponible siempre, con o sin Premium.")).toBeInTheDocument();
    const included = screen.getByRole("heading", { name: "Qué queda igual en Basic" }).closest("section")!;
    expect(within(included).getByText("Generar fórmulas")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Funciones de cada plan" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Comparar planes" }));
    const table = screen.getByRole("table", { name: "Funciones de cada plan" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.getAttribute("scope"))).toEqual(["col", "col", "col"]);
    expect(within(table).getByRole("row", { name: /Generar fórmulas/ })).toHaveTextContent("IncluidoIncluido");
    const reading = within(table).getByRole("row", { name: /Lectura de planillas y archivos con IA/ });
    expect(reading).toHaveTextContent("No incluido");
    expect(reading).toHaveTextContent("Incluido");
    expect(reading).not.toHaveTextContent(/desarrollo|anticipad/i);
  });

  it("el dueño tiene un solo botón principal: 'Hablar con el equipo sobre Premium' con asunto prefijado", async () => {
    mockPlan({ can_manage: true });
    renderPlan();
    const links = await screen.findAllByRole("link", { name: /Hablar con el equipo sobre Premium/ });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", `mailto:team@cloudvalley.vc?subject=${encodeURIComponent("Consulta sobre Premium: Maritos")}`);
    expect(screen.getByRole("heading", { name: "Hablar con el equipo" })).toBeInTheDocument();
    expect(screen.getByText("Para conocer Premium y cómo incorporarlo, escríbenos.")).toBeInTheDocument();
    expect(screen.queryByText(/Sin costo|compromiso/)).not.toBeInTheDocument();
    expect(screen.getByText("team@cloudvalley.vc")).toBeInTheDocument();
  });

  it("el asunto sanea el nombre de la startup (sin saltos de línea ni caracteres de control)", async () => {
    auth.v = { ...auth.v, company_name: "Mari\ntos\u0007 SA" };
    mockPlan({});
    renderPlan();
    const link = await screen.findByRole("link", { name: /Hablar con el equipo sobre Premium/ });
    expect(decodeURIComponent(link.getAttribute("href")!.split("subject=")[1])).toBe("Consulta sobre Premium: Mari tos SA");
  });

  it("Basic cubierto por un fondo: nombra al fondo, nunca montos, y no sugiere pedirle Premium", async () => {
    mockPlan({ payer: "fund", payer_fund_name: "Fondo Norte" });
    renderPlan();
    await screen.findByText(/Fondo Norte cubre el plan Basic de tu startup/);
    expect(screen.queryByText(/pedile.*fondo|pedirle/i)).not.toBeInTheDocument();
  });

  it("vencido: hechos y fecha, se conserva todo, y vuelve a ofrecer hablar con el equipo", async () => {
    mockPlan({ tier: "basic", payer: "none", valid_until: "2026-10-31", state: "expired" });
    renderPlan();
    await screen.findByText("El Premium venció el 31 de octubre de 2026. Puedes seguir viendo y exportando todo lo cargado.");
    expect(screen.getByText("Tu plan: Basic")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "De cargar a mano a que la plataforma lea tu planilla" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Hablar con el equipo sobre Premium/ })).toBeInTheDocument();
  });
});

describe("Tu plan de la startup: Premium y falla de verificación (sin bloque de venta)", () => {
  it("Premium cubierto por el fondo: lo nombra, aclara que depende de la conexión y no ofrece contacto ni bloque", async () => {
    mockPlan({ tier: "premium", sheets_ai: true, payer: "fund", payer_fund_name: "Fondo Norte", valid_until: "2027-03-31" });
    renderPlan();
    await screen.findByText("Tu plan: Premium");
    expect(screen.getByText(/Premium incluido por Fondo Norte\..*mientras la conexión con Fondo Norte esté activa\. Vigente hasta el 31 de marzo de 2027\./)).toBeInTheDocument();
    expect(screen.getByText(/Incluye todo lo de Basic, la lectura de planillas y archivos con IA y el Asistente que opera por ti./)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "De cargar a mano a que la plataforma lea tu planilla" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Hablar con el equipo/ })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Qué incluye tu plan" })).toBeInTheDocument();
  });

  it("Premium propio: detalle abierto con la vigencia y contacto secundario", async () => {
    mockPlan({ tier: "premium", sheets_ai: true, payer: "startup", valid_until: "2027-01-15" });
    renderPlan();
    await screen.findByText("Tu plan: Premium");
    expect(screen.getByRole("table", { name: "Resumen del plan" })).toHaveTextContent("Hasta el 15 de enero de 2027");
    expect(screen.getByRole("table", { name: "Resumen del plan" })).toHaveTextContent("Tu startup");
    expect(screen.getByRole("link", { name: /Hablar con el equipo/ })).toHaveAttribute("href", `mailto:team@cloudvalley.vc?subject=${encodeURIComponent("Tu plan: Maritos")}`);
    expect(screen.queryByRole("link", { name: /Hablar con el equipo sobre Premium/ })).not.toBeInTheDocument();
  });

  it("acceso liberado por vencer: aviso con fecha y qué se conserva, sin urgencia", async () => {
    mockPlan({ tier: "premium", sheets_ai: true, payer: "granted", valid_until: "2026-11-20", state: "expiring" });
    renderPlan();
    await screen.findByText("Tu plan: Premium (acceso liberado)");
    const notice = screen.getByText(/El acceso liberado vence el 20 de noviembre de 2026/);
    expect(notice).toHaveTextContent("puedes seguir viendo y exportando todo lo cargado; solo se pausa la carga nueva con IA.");
    expect(notice).toHaveAttribute("role", "status");
    expect(screen.getByRole("table", { name: "Resumen del plan" })).toHaveTextContent("Por vencer");
    expect(screen.queryByText(/última|ahora mismo|días restantes/i)).not.toBeInTheDocument();
  });

  it("falla de verificación: texto literal, sin bloque de venta y con reintento", async () => {
    mockPlan({ tier: null, state: "check_failed" });
    renderPlan();
    await screen.findByText("No pudimos verificar el plan en este momento. Puedes volver a intentarlo en unos segundos.");
    expect(screen.queryByText(/venció|no incluido|De cargar a mano|Hablar con el equipo sobre Premium/i)).not.toBeInTheDocument();
    fetchMock.mockClear();
    mockPlan({});
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await screen.findByText("Tu plan: Basic");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("Tu plan de la startup: miembro", () => {
  it("ve el plan y el bloque en lectura, sin botón, y que lo gestiona el dueño", async () => {
    mockPlan({ can_manage: false });
    renderPlan();
    await screen.findByText("El plan lo gestiona el dueño de tu startup.");
    expect(screen.getByRole("heading", { name: "De cargar a mano a que la plataforma lea tu planilla" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Hablar con el equipo/ })).not.toBeInTheDocument();
    expect(screen.getByText("team@cloudvalley.vc")).toBeInTheDocument();
  });

  it("con Premium tampoco tiene botón", async () => {
    mockPlan({ tier: "premium", payer: "startup", can_manage: false });
    renderPlan();
    await screen.findByText("El plan lo gestiona el dueño de tu startup.");
    expect(screen.queryByRole("link", { name: /Hablar con el equipo/ })).not.toBeInTheDocument();
  });
});

describe("Tu plan: guardia de textos prohibidos (D90, D97, D101)", () => {
  const cases: [string, Partial<MyPlan>][] = [
    ["Basic dueño", {}],
    ["Basic miembro", { can_manage: false }],
    ["Basic cubierto por fondo", { payer: "fund", payer_fund_name: "Fondo Norte" }],
    ["vencido", { state: "expired", valid_until: "2026-10-31" }],
    ["Premium propio", { tier: "premium", payer: "startup", valid_until: "2027-01-15" }],
    ["Premium por fondo", { tier: "premium", payer: "fund", payer_fund_name: "Fondo Norte" }],
    ["acceso liberado por vencer", { tier: "premium", payer: "granted", valid_until: "2026-11-20", state: "expiring" }],
    ["falla de verificación", { tier: null, state: "check_failed" }],
  ];
  it.each(cases)("%s: sin precios, compra, cifras, guiones largos, emojis, exclamaciones, voseo ni promesas", async (_name, plan) => {
    mockPlan(plan);
    renderPlan();
    await screen.findByRole("heading", { name: /^Tu plan/, level: 2 });
    assertNoForbiddenText();
  });

  it.each([
    ["dueño", {}],
    ["miembro", { can_manage: false }],
    ["vencido", { state: "expired" as const, plan_valid_until: "2026-10-31" }],
    ["sin configurar", { state: "not_configured" as const, plan: null, connection_cap: null }],
  ])("fondo %s: mismas reglas de tú", async (_name, fp) => {
    auth.v = { ...auth.v, role: "investor" };
    mockFundPlan(fp);
    renderPlan();
    await screen.findByRole("heading", { name: "Plan de tu fondo" });
    assertNoForbiddenText("fund");
  });
});

describe("Tu plan: medición anónima del interés (D101)", () => {
  it("el clic en 'Hablar con el equipo sobre Premium' manda plan_interest_click solo con plan_state y origin", async () => {
    mockPlan({});
    renderPlan();
    const link = await screen.findByRole("link", { name: /Hablar con el equipo sobre Premium/ });
    link.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(link);
    expect(analytics.track).toHaveBeenCalledTimes(1);
    const [name, props] = analytics.track.mock.calls[0];
    expect(name).toBe(PLAN_INTEREST_EVENT);
    expect(props).toEqual({ plan_state: "basic_active", origin: "plan_page" });
    // Sin datos personales: ni nombre de la startup ni del fondo, ni correos, ni ids.
    const serialized = JSON.stringify(props);
    for (const personal of ["Maritos", "Fondo Norte", "m@x.com", "team@cloudvalley.vc", "c1", "u1", "@"]) expect(serialized).not.toContain(personal);
  });

  it("si llegó desde el aviso de Premium, el origen es premium_notice", async () => {
    mockPlan({ state: "expired" });
    renderPlan({ pathname: "/plan", state: { from: "premium_notice" } });
    const link = await screen.findByRole("link", { name: /Hablar con el equipo sobre Premium/ });
    link.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(link);
    expect(analytics.track).toHaveBeenCalledWith(PLAN_INTEREST_EVENT, { plan_state: "expired", origin: "premium_notice" });
  });

  it("solo valores de lista blanca: cualquier otro estado se manda como 'other'", () => {
    expect(planInterestProperties("Maritos c1", "plan_page")).toEqual({ plan_state: "other", origin: "plan_page" });
    expect(planInterestProperties("basic_active", "x" as never)).toEqual({ plan_state: "basic_active", origin: "plan_page" });
  });

  it("ver la página no manda el evento de interés", async () => {
    mockPlan({});
    renderPlan();
    await screen.findByText("Tu plan: Basic");
    expect(analytics.track).not.toHaveBeenCalled();
  });
});

describe("Tu plan: contacto y estados de carga", () => {
  it("'Copiar dirección' copia y avisa con role=status", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    mockPlan({});
    renderPlan();
    fireEvent.click(await screen.findByRole("button", { name: /Copiar dirección/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("team@cloudvalley.vc"));
    expect(await screen.findByText("Dirección copiada.")).toHaveAttribute("role", "status");
  });

  it("muestra un estado de carga mientras pide el plan", () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));
    renderPlan();
    expect(screen.getByRole("status", { name: "Cargando…" })).toBeInTheDocument();
  });

  it("un error del servidor muestra el aviso con Reintentar y no inventa un plan", async () => {
    mockPlan({ status: 500 });
    renderPlan();
    // El hook reintenta una vez ante un 5xx (retryUnlessClientError), con la espera por defecto de TanStack Query.
    expect(await screen.findByRole("alert", {}, { timeout: 4000 })).toHaveTextContent("No pudimos cargar el plan.");
    expect(screen.queryByText("Tu plan: Basic")).not.toBeInTheDocument();
    mockPlan({});
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await screen.findByText("Tu plan: Basic");
  });

  it("un 403 explica quién puede verlo", async () => {
    mockPlan({ status: 403 });
    renderPlan();
    expect(await screen.findByRole("alert")).toHaveTextContent("Solo las personas de una startup pueden ver el plan.");
  });

  it("un 401 lleva a login conservando /plan", async () => {
    mockPlan({ status: 401 });
    renderPlan();
    await screen.findByText("login");
    expect(screen.getByTestId("loc")).toHaveTextContent("/login?next=%2Fplan");
  });

  it("fondo con falla de verificación: reintenta sin afirmar bloqueo", async () => {
    auth.v = { ...auth.v, role: "investor" };
    mockFundPlan({ state: "check_failed", plan: null, connection_cap: null });
    renderPlan();
    await screen.findByText(/No pudimos verificar el plan de tu fondo ahora/);
    expect(screen.queryByRole("link", { name: /Comunicarse con CloudValley/ })).not.toBeInTheDocument();
    fetchMock.mockClear();
    mockFundPlan({});
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Tu plan está vigente.")).toBeInTheDocument();
  });
});

describe("PremiumLockedNotice", () => {
  function StateProbe() {
    const l = useLocation();
    return <p data-testid="state">{JSON.stringify(l.state)}</p>;
  }

  it("dice que es parte de Premium, sin 'subir de plan', y enlaza a /plan marcando el origen", () => {
    render(
      <MemoryRouter initialEntries={["/sources"]}>
        <Routes>
          <Route path="/sources" element={<PremiumLockedNotice />} />
          <Route path="/plan" element={<StateProbe />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Esta función es parte de Premium.");
    expect(screen.getByRole("status")).not.toHaveTextContent(/subir de plan|comprar|se activa/i);
    const link = screen.getByRole("link", { name: "Ver Tu plan" });
    expect(link).toHaveAttribute("href", "/plan");
    fireEvent.click(link);
    expect(screen.getByTestId("state")).toHaveTextContent('{"from":"premium_notice"}');
  });
});
