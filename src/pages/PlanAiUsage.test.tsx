import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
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

describe("Tu plan: uso de IA del mes (D99)", () => {
  it("el dueño ve cuánto usó y que se renueva el día 1", async () => {
    body = () => ({ plan: plan(), ai_credits: { state: "ok", used: 42, limit: 600, remaining: 558, renews_at: "2026-12-01T00:00:00+00:00" } });
    renderUi(<Plan />);
    expect(await screen.findByTestId("ai-usage")).toHaveTextContent("Has usado 42 de 600 consultas de IA este mes. Se renuevan el día 1.");
  });

  it("quien no es dueño ve solo el estado y la renovación, sin cifras", async () => {
    body = () => ({ plan: plan({ can_manage: false }), ai_credits: { state: "ok", renews_at: "2026-12-01T00:00:00+00:00" } });
    renderUi(<Plan />);
    const line = await screen.findByTestId("ai-usage");
    expect(line).toHaveTextContent("Quedan consultas de IA este mes. Se renuevan el día 1.");
    expect(line.textContent).not.toMatch(/\d+ de \d+/);
  });

  it("agotado: lo dice con la fecha de renovación", async () => {
    body = () => ({ plan: plan(), ai_credits: { state: "exhausted", used: 150, limit: 150, remaining: 0, renews_at: "2026-12-01T00:00:00+00:00" } });
    renderUi(<Plan />);
    expect(await screen.findByTestId("ai-usage")).toHaveTextContent("Se agotaron las consultas de IA de este mes. Se renuevan el 1 de diciembre de 2026. Si necesitas más, escríbenos a team@cloudvalley.vc.");
    expect(screen.getByRole("link", { name: "team@cloudvalley.vc" }).getAttribute("href")).toMatch(/^mailto:team@cloudvalley\.vc/);
  });

  it("no configurado y falla de verificación no inventan cifras", async () => {
    body = () => ({ plan: plan(), ai_credits: { state: "not_configured", used: 0, limit: null, remaining: null, renews_at: null } });
    const first = renderUi(<Plan />);
    expect(await screen.findByTestId("ai-usage")).toHaveTextContent("Tu cupo mensual de IA todavía no está configurado. Escríbenos y lo activamos.");
    first.unmount();
    body = () => ({ plan: plan(), ai_credits: { state: "check_failed", used: null, limit: null, remaining: null, renews_at: "2026-12-01T00:00:00+00:00" } });
    renderUi(<Plan />);
    expect(await screen.findByTestId("ai-usage")).toHaveTextContent("No pudimos verificar tu uso de IA en este momento.");
  });

  it("si el servidor no manda ai_credits no se muestra la línea", async () => {
    body = () => ({ plan: plan() });
    renderUi(<Plan />);
    await screen.findByText("Plan Premium");
    expect(screen.queryByTestId("ai-usage")).not.toBeInTheDocument();
  });
});

describe("Tu plan: aviso al 80% del cupo (D109)", () => {
  const ok = (used: number, limit: number | null) => ({ state: "ok", used, limit, remaining: limit === null ? null : limit - used, renews_at: "2026-12-01T00:00:00+00:00" });
  it("el dueño con 80% o más ve cuántas le quedan y el correo como enlace mailto", async () => {
    body = () => ({ plan: plan(), ai_credits: ok(120, 150) });
    renderUi(<Plan />);
    expect(await screen.findByTestId("ai-usage")).toHaveTextContent("Te quedan 30 consultas este mes. Si necesitas más, escríbenos a team@cloudvalley.vc.");
    expect(screen.getByRole("link", { name: "team@cloudvalley.vc" }).getAttribute("href")).toMatch(/^mailto:team@cloudvalley\.vc/);
  });
  it("por debajo del 80% o con tope 0 no hay aviso", () => {
    expect(describeAiUsage(ok(119, 150) as never, true)).not.toMatch(/Te quedan/);
    expect(describeAiUsage(ok(0, 0) as never, true)).not.toMatch(/Te quedan/);
  });
  it("el miembro no recibe cifras ni aviso aunque esté al 90%", async () => {
    body = () => ({ plan: plan({ can_manage: false }), ai_credits: { state: "ok", renews_at: "2026-12-01T00:00:00+00:00" } });
    renderUi(<Plan />);
    const line = await screen.findByTestId("ai-usage");
    expect(line).toHaveTextContent("Quedan consultas de IA este mes. Se renuevan el día 1.");
    expect(line.textContent).not.toMatch(/Te quedan|team@/);
    expect(describeAiUsage(ok(90, 100) as never, false)).toBe("Quedan consultas de IA este mes. Se renuevan el día 1.");
  });
  it("el fondo dueño también recibe el aviso", async () => {
    body = () => ({
      fund_plan: { plan: "basic", plan_valid_until: null, state: "active", connection_cap: 5, connected_count: 1, reserved_invites_count: 0, occupied: 1, available: 4, can_manage: true },
      ai_credits: ok(90, 100),
    });
    renderUi(<FundPlanCard />);
    expect(await screen.findByTestId("ai-usage")).toHaveTextContent("Te quedan 10 consultas este mes.");
  });
  it("exempt (admin) y unavailable no dicen que no se pudo verificar", () => {
    expect(describeAiUsage({ state: "exempt" }, true)).not.toMatch(/No pudimos verificar/);
    expect(describeAiUsage({ state: "exempt" }, true)).toBe("Tu cuenta no tiene tope mensual de IA.");
    expect(describeAiUsage({ state: "unavailable" }, false)).toBe("El Asistente no está disponible por ahora.");
  });
});

describe("Plan del fondo: uso de IA", () => {
  it("el dueño del fondo ve su uso; nunca el de las startups", async () => {
    body = () => ({
      fund_plan: { plan: "basic", plan_valid_until: null, state: "active", connection_cap: 5, connected_count: 1, reserved_invites_count: 0, occupied: 1, available: 4, can_manage: true },
      ai_credits: { state: "ok", used: 10, limit: 100, remaining: 90, renews_at: "2026-12-01T00:00:00+00:00" },
    });
    renderUi(<FundPlanCard />);
    expect(await screen.findByTestId("ai-usage")).toHaveTextContent("Has usado 10 de 100 consultas de IA este mes. Se renuevan el día 1.");
  });
});

describe("Mensajes de créditos: salida por rol, en tú", () => {
  it("credits_exhausted: el dueño sabe qué hacer; el miembro, quién gestiona; el fondo, a quién escribir; el admin, dónde ajustar", () => {
    expect(aiCreditFailure("credits_exhausted", "owner").message).toMatch(/Se renuevan el día 1\..*escríbenos a team@cloudvalley\.vc/);
    expect(aiCreditFailure("credits_exhausted", "member").message).toMatch(/lo gestiona el dueño de la startup/);
    expect(aiCreditFailure("credits_exhausted", "fund").message).toMatch(/cupo del fondo.*team@cloudvalley\.vc/);
    expect(aiCreditFailure("credits_exhausted", "admin").message).toMatch(/Planes y datos/);
  });
  it("ai_credits_check_failed es reintentable y el resto no", () => {
    expect(aiCreditFailure("ai_credits_check_failed", "owner").retryable).toBe(true);
    expect(aiCreditFailure("credits_exhausted", "owner").retryable).toBe(false);
    expect(aiCreditFailure("ai_credits_not_configured", "owner").message).toBe("El Asistente no está disponible por ahora.");
  });
  it("ai_credits_account_unresolved pide seleccionar una startup solo al admin", () => {
    expect(aiCreditFailure("ai_credits_account_unresolved", "admin").message).toMatch(/selecciona una startup/);
    expect(aiCreditFailure("ai_credits_account_unresolved", "owner").message).not.toMatch(/seleccionar/);
  });
  it("ningún texto usa voseo ni cifras de otras cuentas", () => {
    for (const code of ["credits_exhausted", "ai_credits_not_configured", "ai_credits_check_failed", "ai_credits_account_unresolved"] as const)
      for (const a of ["owner", "member", "fund", "admin"] as const) expect(aiCreditFailure(code, a).message).not.toMatch(/\b(tenés|podés|probá|revisá|escribí|usted|su|sus|escriba|reintente)\b|\d{2,}/i);
    expect(describeAiUsage({ state: "ok", used: 1, limit: 2 }, true)).not.toMatch(/tenés|usaste/i);
  });
});
