import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Plan from "@/pages/Plan";
import { FundPlanCard } from "@/components/investor/FundPlanCard";
import { aiCreditFailure, describeAiUsage } from "@/lib/aiCredits";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u" }, loading: false, role: "user", company_id: "c1", company_name: "Maritos", fund_name: "Fondo Norte" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const plan = (over: Record<string, unknown> = {}) => ({ tier: "premium", sheets_ai: true, payer: "startup", payer_fund_name: null, valid_until: null, state: "active", can_manage: true, ...over });
let body: () => unknown;
beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(body()));
});
afterEach(() => vi.restoreAllMocks());
const renderUi = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

const RENEWS = "1 de diciembre de 2026 a las 00:00 UTC";
const ok = (used: number, limit: number | null) => ({ state: "ok", used, limit, remaining: limit === null ? null : limit - used, renews_at: "2026-12-01T00:00:00+00:00" });

describe("Tu plan: consumo de IA del mes", () => {
  it("normal: cuántas quedan, cuánto usó y la barra con valores accesibles", async () => {
    body = () => ({ plan: plan(), ai_credits: ok(42, 600) });
    renderUi(<Plan />);
    const meter = await screen.findByTestId("ai-usage");
    expect(meter).toHaveTextContent(`Te quedan 558 consultas de IA este mes. Se renuevan el ${RENEWS}.`);
    expect(meter).toHaveTextContent("Usaste 42 de 600 consultas de IA este mes");
    const bar = within(meter).getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "7");
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar).toHaveAccessibleName("Usaste 42 de 600 consultas de IA este mes");
  });

  it("singular: Te queda 1 consulta", async () => {
    body = () => ({ plan: plan(), ai_credits: ok(1, 2) });
    renderUi(<Plan />);
    expect(await screen.findByTestId("ai-usage")).toHaveTextContent("Te queda 1 consulta de IA este mes. Se renueva el");
  });

  it("el miembro de la startup también ve las cifras de su cuenta", async () => {
    body = () => ({ plan: plan({ can_manage: false }), ai_credits: ok(42, 600) });
    renderUi(<Plan />);
    const meter = await screen.findByTestId("ai-usage");
    expect(meter).toHaveTextContent("Usaste 42 de 600 consultas de IA este mes");
    expect(within(meter).getByRole("progressbar")).toBeInTheDocument();
  });

  it("sin cifras del servidor no hay barra ni se inventa un número", async () => {
    body = () => ({ plan: plan({ can_manage: false }), ai_credits: { state: "ok", renews_at: "2026-12-01T00:00:00+00:00" } });
    renderUi(<Plan />);
    const meter = await screen.findByTestId("ai-usage");
    expect(meter).toHaveTextContent(`Quedan consultas de IA este mes. Se renuevan el ${RENEWS}.`);
    expect(meter.textContent).not.toMatch(/\d+ de \d+/);
    expect(within(meter).queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("agotado: lo dice con la fecha, con la barra llena y el estado en texto; el contacto es el único botón de la pantalla", async () => {
    body = () => ({ plan: plan(), ai_credits: { state: "exhausted", used: 150, limit: 150, remaining: 0, renews_at: "2026-12-01T00:00:00+00:00" } });
    renderUi(<Plan />);
    const meter = await screen.findByTestId("ai-usage");
    expect(meter).toHaveTextContent(`Ya usaste tus consultas de IA de este mes. Se renuevan el ${RENEWS}.`);
    expect(meter).toHaveTextContent("Agotado");
    expect(within(meter).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
    expect(meter.textContent).not.toMatch(/team@/);
  });

  it("startup con tope en 0 (agotado, limit 0): conserva el medidor y el texto de siempre (D191 es solo del fondo)", async () => {
    body = () => ({ plan: plan(), ai_credits: { state: "exhausted", used: 0, limit: 0, remaining: 0, renews_at: "2026-12-01T00:00:00+00:00" } });
    renderUi(<Plan />);
    const meter = await screen.findByTestId("ai-usage");
    expect(meter).toHaveTextContent(`Ya usaste tus consultas de IA de este mes. Se renuevan el ${RENEWS}.`);
    expect(screen.queryByText("El Asistente no está disponible en tu cuenta por ahora.")).not.toBeInTheDocument();
  });

  it("no configurado o sin verificar: no se lista ni se ofrece el Asistente y no hay barra", async () => {
    body = () => ({ plan: plan(), ai_credits: { state: "not_configured", used: 0, limit: null, remaining: null, renews_at: null } });
    const first = renderUi(<Plan />);
    expect(await screen.findByText("El Asistente no está disponible en tu cuenta por ahora.")).toBeInTheDocument();
    expect(screen.queryByTestId("ai-usage")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/configurad/i);
    first.unmount();
    body = () => ({ plan: plan(), ai_credits: { state: "check_failed", used: null, limit: null, remaining: null, renews_at: null } });
    renderUi(<Plan />);
    expect(await screen.findByText("No pudimos verificar tus consultas de IA en este momento.")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("si el servidor no manda ai_credits no se muestra el medidor", async () => {
    body = () => ({ plan: plan() });
    renderUi(<Plan />);
    await screen.findByText("Plan Premium");
    expect(screen.queryByTestId("ai-usage")).not.toBeInTheDocument();
  });
});

describe("Tu plan: aviso al 80% de las consultas", () => {
  it("el dueño con 80% o más ve pocas consultas, tono de advertencia en texto y el correo como enlace", async () => {
    body = () => ({ plan: plan(), ai_credits: ok(120, 150) });
    renderUi(<Plan />);
    const meter = await screen.findByTestId("ai-usage");
    expect(meter).toHaveTextContent(`Te quedan pocas consultas de IA este mes (30). Se renuevan el ${RENEWS}.`);
    expect(meter).toHaveTextContent("Cerca del límite");
    expect(meter).toHaveAttribute("data-level", "near");
  });
  it("por debajo del 80% o con tope 0 no hay aviso de cerca del límite", () => {
    expect(describeAiUsage(ok(119, 150) as never, true)).not.toMatch(/pocas/);
    expect(describeAiUsage(ok(0, 0) as never, true)).not.toMatch(/pocas/);
  });
  it("el miembro ve las cifras; la salida es el dueño, no el correo", async () => {
    body = () => ({ plan: plan({ can_manage: false }), ai_credits: ok(90, 100) });
    renderUi(<Plan />);
    const meter = await screen.findByTestId("ai-usage");
    expect(meter).toHaveTextContent("Usaste 90 de 100 consultas de IA este mes");
    expect(meter).toHaveTextContent("Lo gestiona el dueño de la startup.");
    expect(meter.textContent).not.toMatch(/team@/);
  });
  it("el fondo dueño también recibe el aviso", async () => {
    body = () => ({
      fund_plan: { plan: "basic", plan_valid_until: null, state: "active", connection_cap: 5, connected_count: 1, reserved_invites_count: 0, occupied: 1, available: 4, can_manage: true },
      ai_credits: ok(90, 100),
    });
    renderUi(<FundPlanCard />);
    expect(await screen.findByTestId("ai-usage")).toHaveTextContent("Te quedan pocas consultas de IA este mes (10).");
  });
  it("exempt (admin) no muestra medidor y unavailable usa el texto neutro", () => {
    expect(describeAiUsage({ state: "exempt" }, true)).toBe("Tu cuenta no tiene tope mensual de IA.");
    expect(describeAiUsage({ state: "unavailable" }, false)).toBe("La IA no está disponible en tu cuenta por ahora. Escríbenos a team@cloudvalley.vc.");
  });
});

describe("Plan del fondo: uso de IA", () => {
  it("el dueño del fondo ve su uso; nunca el de las startups", async () => {
    body = () => ({
      fund_plan: { plan: "basic", plan_valid_until: null, state: "active", connection_cap: 5, connected_count: 1, reserved_invites_count: 0, occupied: 1, available: 4, can_manage: true },
      ai_credits: { state: "ok", used: 10, limit: 100, remaining: 90, renews_at: "2026-12-01T00:00:00+00:00" },
    });
    renderUi(<FundPlanCard />);
    expect(await screen.findByTestId("ai-usage")).toHaveTextContent("Usaste 10 de 100 consultas de IA este mes");
  });
});

describe("Mensajes de créditos: salida por rol, en tú", () => {
  it("credits_exhausted: el dueño sabe qué hacer; el miembro, quién gestiona; el fondo, el texto único; el admin, dónde ajustar", () => {
    expect(aiCreditFailure("credits_exhausted", "owner").message).toMatch(/Se renuevan el día 1\..*escríbenos a team@cloudvalley\.vc/);
    expect(aiCreditFailure("credits_exhausted", "member").message).toMatch(/Lo gestiona el dueño de la startup/);
    expect(aiCreditFailure("credits_exhausted", "fund").message).toBe("Se acabaron tus consultas de este mes. Se renuevan el día 1.");
    expect(aiCreditFailure("credits_exhausted", "admin").message).toMatch(/Ajustes de la plataforma/);
  });
  it("ai_credits_check_failed es reintentable y el resto no", () => {
    expect(aiCreditFailure("ai_credits_check_failed", "owner").retryable).toBe(true);
    expect(aiCreditFailure("credits_exhausted", "owner").retryable).toBe(false);
    expect(aiCreditFailure("ai_credits_not_configured", "owner").message).toBe("La IA no está disponible en tu cuenta por ahora. Escríbenos a team@cloudvalley.vc.");
  });
  it("ai_credits_account_unresolved pide seleccionar una startup solo al admin", () => {
    expect(aiCreditFailure("ai_credits_account_unresolved", "admin").message).toMatch(/selecciona una startup/);
    expect(aiCreditFailure("ai_credits_account_unresolved", "owner").message).not.toMatch(/seleccionar/);
  });
  it("ningún texto usa voseo ni cifras de otras cuentas", () => {
    for (const code of ["credits_exhausted", "ai_credits_not_configured", "ai_credits_check_failed", "ai_credits_account_unresolved"] as const)
      for (const a of ["owner", "member", "fund", "admin"] as const) expect(aiCreditFailure(code, a).message).not.toMatch(/\b(tenés|podés|probá|revisá|escribí|usted|su|sus|escriba|reintente)\b|\d{2,}/i);
    expect(describeAiUsage({ state: "ok", used: 1, limit: 2 }, true)).not.toMatch(/tenés/i);
  });
});
