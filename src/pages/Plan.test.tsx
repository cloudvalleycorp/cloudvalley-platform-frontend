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
  ["voseo", /\b(tenés|podés|querés|seguís|hablá|reintentá|probá|cargá|escribí|escribinos|escribinós|pedile|pedí|mirá|revisá|subí|andá|sos|vos|contactanos|selecciónala)\b/i],
  ["promesas no verificadas", /gratis|sin cobro|ilimitad|sincroniz|entrena|disponible hoy|ya lee|cuenta regresiva|últim[oa]s? (lugares|cupos)/i],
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
  // La ilustración de la planilla lleva la moneda de ejemplo (USD): no es un precio, se revisa aparte.
  clone.querySelectorAll('[data-testid="spreadsheet-illustration"]').forEach((n) => n.remove());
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
    await screen.findByText("Plan Basic");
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
    auth.v = { ...auth.v, role: "investor", fund_id: "f1" };
    mockFundPlan({});
    renderPlan();
    expect(await screen.findByText("Tu plan está vigente.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tu plan");
    expect(screen.getByRole("heading", { name: "Plan de tu fondo" })).toBeInTheDocument();
    expect(screen.getByText("3 de 10 conectadas, 2 reservadas por invitaciones. Te quedan 5 lugares disponibles.")).toBeInTheDocument();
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
    await screen.findByText("Plan Basic");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/get-plan$/);
    expect(init).toMatchObject({ credentials: "include" });
  });
});

describe("Tu plan de la startup: Basic con el bloque de Premium", () => {
  it("resumen compacto: el detalle del plan arranca plegado y se abre", async () => {
    mockPlan({});
    renderPlan();
    await screen.findByText("Plan Basic");
    expect(screen.getByText("Tu startup tiene todo lo necesario para cargar datos a mano, armar Reportes y usar el Asistente.")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Resumen del plan" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver detalle del plan" }));
    const table = screen.getByRole("table", { name: "Resumen del plan" });
    expect(table).toHaveTextContent("Vigente");
    expect(table).toHaveTextContent("Sin vencimiento");
  });

  it("el bloque principal contrasta la carga manual con la lectura de planillas, sin promesas de tareas ni exportación", async () => {
    mockPlan({});
    renderPlan();
    const hero = (await screen.findByRole("heading", { name: "Sube tu planilla en lugar de copiar números" })).closest("section")!;
    expect(within(hero).getByText(/Con Premium, la plataforma lee la planilla que ya usas/)).toBeInTheDocument();
    expect(within(hero).getByRole("heading", { name: "Hoy, con carga manual" })).toBeInTheDocument();
    expect(within(hero).getByRole("heading", { name: "Con Premium" })).toBeInTheDocument();
    expect(within(hero).getByText("Subes el archivo .xlsx, .xls o .csv que ya usas, de hasta 25 MB, o conectas tu Google Sheets.")).toBeInTheDocument();
    expect(within(hero).getByText("Tienes más consultas de IA al mes para el Asistente y para leer planillas.")).toBeInTheDocument();
    expect(within(hero).getByText("Si una carga no era la correcta, la deshaces.")).toBeInTheDocument();
    // Sin cifras de cupo, sin tareas, sin exportación, sin "mismos permisos", sin entrenamiento ni quién sube planillas.
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/\b150\b|\b600\b|tareas|exporta|mismos permisos|entrena/i);
    expect(text).not.toMatch(/(la|las) sube|solo el dueño|también los miembros/i);
    // La tarjeta "Cómo funciona" ya no existe.
    expect(screen.queryByRole("heading", { name: /Cómo funciona/ })).not.toBeInTheDocument();
    // La pieza visual está marcada como ilustración, con moneda y año.
    expect(within(hero).getByText("Ilustración con datos de ejemplo. No son tus datos.")).toBeInTheDocument();
    const table = within(hero).getByRole("table", { name: "Planilla de ejemplo con la columna Ventas marcada" });
    expect(table).toHaveTextContent("Ventas (USD)");
    expect(table).toHaveTextContent("Ene 2026");
  });

  it("'Si cambias de plan' va dentro del bloque Premium, con el botón al pie; 'Lo que ya tienes en Basic' después", async () => {
    mockPlan({});
    renderPlan();
    const hero = (await screen.findByRole("heading", { name: "Sube tu planilla en lugar de copiar números" })).closest("section")!;
    expect(within(hero).getByRole("heading", { name: "Si cambias de plan" })).toBeInTheDocument();
    expect(within(hero).getByText("Si Premium termina, conservas todo lo cargado y tus Reportes.")).toBeInTheDocument();
    const link = within(hero).getByRole("link", { name: /Hablar con el equipo sobre Premium/ });
    const included = screen.getByRole("heading", { name: "Lo que ya tienes en Basic" });
    expect(link.compareDocumentPosition(included) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Hablar con el equipo" })).not.toBeInTheDocument();
  });

  it("'Lo que ya tienes en Basic' con el Asistente, un ejemplo y la comparación plegada", async () => {
    mockPlan({});
    renderPlan();
    const included = (await screen.findByRole("heading", { name: "Lo que ya tienes en Basic" })).closest("section")!;
    expect(within(included).getByText("Asistente que responde sobre tus datos y genera fórmulas")).toBeInTheDocument();
    expect(within(included).getByText("Asistente que crea métricas y Reportes cuando lo confirmas")).toBeInTheDocument();
    expect(within(included).getByText(/Prueba pedirle al Asistente/)).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Funciones de cada plan" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Comparar planes" }));
    const table = screen.getByRole("table", { name: "Funciones de cada plan" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.getAttribute("scope"))).toEqual(["col", "col", "col"]);
    const writes = within(table).getByRole("row", { name: /Asistente que escribe/ });
    expect(writes).toHaveTextContent("Incluido, con consultas mensuales");
    expect(writes).toHaveTextContent("Incluido, con más consultas mensuales");
    const upload = within(table).getByRole("row", { name: /Lectura de planillas y archivos con IA/ });
    expect(upload).toHaveTextContent("No incluido");
    expect(upload).toHaveTextContent("Incluido");
    expect(within(table).getByRole("row", { name: /Espacio para tus documentos/ })).toHaveTextContent("Según tu plan");
    expect(screen.getByText("Lo que ya cargaste siempre sigue siendo tuyo.")).toBeInTheDocument();
    expect(screen.getByText(/Si necesitas más espacio o la lectura de archivos con IA, escríbenos a/)).toBeInTheDocument();
  });

  it("el dueño tiene un solo botón principal: 'Hablar con el equipo sobre Premium' con asunto prefijado", async () => {
    mockPlan({ can_manage: true });
    renderPlan();
    const links = await screen.findAllByRole("link", { name: /Hablar con el equipo sobre Premium/ });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", `mailto:team@cloudvalley.vc?subject=${encodeURIComponent("Consulta sobre Premium: Maritos")}`);
    expect(screen.getByText("Escríbenos para conocer Premium y cómo activarlo para tu startup.")).toBeInTheDocument();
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

  it("Basic cubierto por un fondo: dice 'Tu conexión' (nunca el nombre del fondo), nunca montos, y no sugiere pedirle Premium", async () => {
    mockPlan({ payer: "fund", payer_fund_name: "Fondo Norte" });
    renderPlan();
    await screen.findByText(/Tu conexión con un fondo cubre el plan Basic de tu startup/);
    expect(document.body.textContent).not.toContain("Fondo Norte");
    expect(screen.queryByText(/pídele.*fondo|pedirle (a|al) (tu )?fondo/i)).not.toBeInTheDocument();
  });

  it("vencido: hechos y fecha, se conserva todo, y vuelve a ofrecer hablar con el equipo", async () => {
    mockPlan({ tier: "basic", payer: "none", valid_until: "2026-10-31", state: "expired" });
    renderPlan();
    await screen.findByText(/Tu Premium venció el 31 de octubre de 2026\. Conservas todo lo cargado y tus Reportes\./);
    expect(screen.getByText("Plan Basic")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sube tu planilla en lugar de copiar números" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Hablar con el equipo sobre Premium/ })).toBeInTheDocument();
    // Basic no está vencido: el detalle dice Vigente y no menciona "Venció" ni "Ninguno" (12.6.3).
    fireEvent.click(screen.getByRole("button", { name: "Ver detalle del plan" }));
    const detail = screen.getByRole("table", { name: "Resumen del plan" });
    expect(detail).toHaveTextContent("Vigente");
    expect(detail).not.toHaveTextContent(/Venció|Ninguno|Cubierto por/);
  });
});

describe("Tu plan de la startup: Premium y falla de verificación (sin bloque de venta)", () => {
  it("Premium cubierto por el fondo: dice 'Tu conexión' sin nombrarlo, aclara que depende de la conexión y no ofrece contacto ni bloque", async () => {
    mockPlan({ tier: "premium", sheets_ai: true, payer: "fund", payer_fund_name: "Fondo Norte", valid_until: "2027-03-31" });
    renderPlan();
    await screen.findByText("Plan Premium");
    expect(screen.getByText(/Tu conexión con un fondo cubre tu Premium mientras tu startup siga conectada\. Además de todo lo de Basic/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("Fondo Norte");
    expect(screen.queryByRole("heading", { name: "Sube tu planilla en lugar de copiar números" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Hablar con el equipo/ })).not.toBeInTheDocument();
    // Con Premium la lista suma lo de Premium (UX-4).
    const included = screen.getByRole("heading", { name: "Qué incluye tu plan" }).closest("section")!;
    expect(within(included).getByText("Subir planillas .xlsx, .xls y .csv, y conectar Google Sheets")).toBeInTheDocument();
    expect(within(included).getByText("Más consultas de IA al mes")).toBeInTheDocument();
  });

  it("Basic cubierto por un fondo que vence pronto no dice 'Por vencer'", async () => {
    mockPlan({ payer: "fund", payer_fund_name: "Fondo Norte", valid_until: "2026-11-20", state: "expiring" });
    renderPlan();
    await screen.findByText("Plan Basic");
    fireEvent.click(screen.getByRole("button", { name: "Ver detalle del plan" }));
    const detail = screen.getByRole("table", { name: "Resumen del plan" });
    expect(detail).toHaveTextContent("Vigente");
    expect(detail).toHaveTextContent("Cubierto por tu conexión hasta el 20 de noviembre de 2026");
    expect(detail).not.toHaveTextContent("Fondo Norte");
    expect(document.body.textContent).not.toMatch(/Por vencer/);
  });

  it("Premium propio: detalle abierto con la vigencia y contacto secundario", async () => {
    mockPlan({ tier: "premium", sheets_ai: true, payer: "startup", valid_until: "2027-01-15" });
    renderPlan();
    await screen.findByText("Plan Premium");
    expect(screen.getByRole("table", { name: "Resumen del plan" })).toHaveTextContent("Hasta el 15 de enero de 2027");
    expect(screen.getByRole("table", { name: "Resumen del plan" })).toHaveTextContent("Tu startup");
    expect(screen.getByRole("link", { name: /Hablar con el equipo/ })).toHaveAttribute("href", `mailto:team@cloudvalley.vc?subject=${encodeURIComponent("Tu plan: Maritos")}`);
    expect(screen.queryByRole("link", { name: /Hablar con el equipo sobre Premium/ })).not.toBeInTheDocument();
  });

  it("acceso liberado por vencer: aviso con fecha y qué se conserva, sin urgencia", async () => {
    mockPlan({ tier: "premium", sheets_ai: true, payer: "granted", valid_until: "2026-11-20", state: "expiring" });
    renderPlan();
    await screen.findByText("Plan Premium (acceso liberado)");
    const notice = screen.getByText(/Tu acceso liberado vence el 20 de noviembre de 2026/);
    expect(notice).toHaveTextContent("conservas todo lo cargado y tus Reportes, y ya no puedes subir ni actualizar planillas.");
    expect(notice).not.toHaveAttribute("role");
    expect(screen.getByRole("table", { name: "Resumen del plan" })).toHaveTextContent("Por vencer");
    expect(screen.queryByText(/última|ahora mismo|días restantes/i)).not.toBeInTheDocument();
  });

  it("falla de verificación: texto literal, sin bloque de venta y con reintento", async () => {
    mockPlan({ tier: null, state: "check_failed" });
    renderPlan();
    await screen.findByText("No pudimos verificar tu plan en este momento. Tus datos no cambian. Vuelve a intentarlo en unos segundos.");
    expect(screen.queryByText(/venció|no incluido|De cargar a mano|Hablar con el equipo sobre Premium/i)).not.toBeInTheDocument();
    fetchMock.mockClear();
    mockPlan({});
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await screen.findByText("Plan Basic");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("Tu plan de la startup: miembro", () => {
  it("ve el plan y el bloque en lectura, sin botón, y que lo gestiona el dueño", async () => {
    mockPlan({ can_manage: false });
    renderPlan();
    await screen.findByText(/El plan lo gestiona el dueño de tu startup\. Si te interesa Premium, coméntaselo\./);
    expect(screen.getByRole("heading", { name: "Sube tu planilla en lugar de copiar números" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Hablar con el equipo/ })).not.toBeInTheDocument();
    expect(screen.getByText("team@cloudvalley.vc")).toBeInTheDocument();
    // Variante del miembro: sin promesa de escritura del Asistente ni de quién sube planillas.
    expect(screen.getByText(/Prueba preguntarle al Asistente/)).toBeInTheDocument();
    expect(screen.queryByText(/Asistente que crea métricas/)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/mismos permisos|la sube|las sube|solo el dueño/i);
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
    await screen.findByRole("heading", { name: /^Plan/, level: 2 });
    assertNoForbiddenText();
  });

  it.each([
    ["dueño", {}],
    ["miembro", { can_manage: false }],
    ["vencido", { state: "expired" as const, plan_valid_until: "2026-10-31" }],
    ["sin configurar", { state: "not_configured" as const, plan: null, connection_cap: null }],
  ])("fondo %s: mismas reglas de tú", async (_name, fp) => {
    auth.v = { ...auth.v, role: "investor", fund_id: "f1" };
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
    await screen.findByText("Plan Basic");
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
    expect(screen.queryByText("Plan Basic")).not.toBeInTheDocument();
    mockPlan({});
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await screen.findByText("Plan Basic");
  });

  it("un 403 explica quién puede verlo", async () => {
    mockPlan({ status: 403 });
    renderPlan();
    expect(await screen.findByRole("alert")).toHaveTextContent("Solo el equipo de la startup puede ver su plan.");
  });

  it("un 401 lleva a login conservando /plan", async () => {
    mockPlan({ status: 401 });
    renderPlan();
    await screen.findByText("login");
    expect(screen.getByTestId("loc")).toHaveTextContent("/login?next=%2Fplan");
  });

  it("fondo con falla de verificación: reintenta sin afirmar bloqueo", async () => {
    auth.v = { ...auth.v, role: "investor", fund_id: "f1" };
    mockFundPlan({ state: "check_failed", plan: null, connection_cap: null });
    renderPlan();
    await screen.findByText(/No pudimos verificar el plan de tu fondo\./);
    expect(screen.queryByRole("link", { name: /Hablar con el equipo/ })).not.toBeInTheDocument();
    fetchMock.mockClear();
    mockFundPlan({});
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Tu plan está vigente.")).toBeInTheDocument();
  });
});

describe("Tu plan del fondo: estructura", () => {
  beforeEach(() => {
    auth.v = { ...auth.v, role: "investor", fund_id: "f1" };
  });

  it("sin fila Plan: vigencia y cupos disponibles, y un solo botón del dueño", async () => {
    mockFundPlan({ plan: "premium", plan_valid_until: "2027-03-31" });
    renderPlan();
    await screen.findByText("Tu plan está vigente.");
    expect(screen.queryByRole("rowheader", { name: "Plan" })).not.toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Vigencia" }).nextSibling).toHaveTextContent("Hasta el 31 de marzo de 2027");
    expect(screen.getAllByRole("link", { name: /Hablar con el equipo/ })).toHaveLength(1);
    expect(screen.getByText(/Para ampliar lugares o renovar tu plan, escríbenos a/)).toBeInTheDocument();
  });

  it("el miembro no ve botón ni 'Para ampliar o renovar'", async () => {
    mockFundPlan({ can_manage: false, plan: "basic" });
    renderPlan();
    await screen.findByText("Tu plan está vigente.");
    expect(screen.queryByRole("rowheader", { name: "Plan" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Hablar con el equipo/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Para ampliar/)).not.toBeInTheDocument();
    expect(screen.getByText("El plan y los lugares los gestiona el dueño de tu fondo.")).toBeInTheDocument();
  });

  it("cupo lleno: muestra la causa y no repite el estado", async () => {
    mockFundPlan({ available: 0, occupied: 10, connected_count: 8, reserved_invites_count: 2 });
    renderPlan();
    expect(await screen.findByText("Llegaste al máximo de startups conectadas de tu plan. Para ampliarlo, escríbenos.")).toBeInTheDocument();
    expect(screen.queryByText("Tu plan está vigente.")).not.toBeInTheDocument();
    expect(screen.queryByText(/cupos? libres?/)).not.toBeInTheDocument();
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
    const link = screen.getByRole("link", { name: "Ver tu plan" });
    expect(link).toHaveAttribute("href", "/plan");
    fireEvent.click(link);
    expect(screen.getByTestId("state")).toHaveTextContent('{"from":"premium_notice"}');
  });
});
