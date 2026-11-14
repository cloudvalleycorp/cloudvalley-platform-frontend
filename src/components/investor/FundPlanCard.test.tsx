import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FundPlanCard } from "@/components/investor/FundPlanCard";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ fund_name: "Fondo Norte" }) }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const fp = (over: Record<string, unknown> = {}) => ({
  plan: "basic", plan_valid_until: null, state: "active", connection_cap: 10, connected_count: 3, reserved_invites_count: 2, occupied: 5, available: 5, can_manage: true, ...over,
});
let response: () => Response;

beforeEach(() => {
  response = () => json({ fund_plan: fp() });
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => response());
});
afterEach(() => vi.restoreAllMocks());

const renderIt = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <FundPlanCard />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("FundPlanCard (registro formal)", () => {
  it("vigente: plan, vigencia y cupos 'X de N' con reservados, sin montos ni datos de startups", async () => {
    renderIt();
    expect(await screen.findByText("Su plan está vigente.")).toBeInTheDocument();
    expect(screen.getByText("Cupos: 3 de 10, 2 reservados por invitaciones")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Plan y cupos de su fondo" })).toHaveTextContent("Sin vencimiento");
    expect(document.body.textContent).not.toMatch(/\$|USD|precio/i);
  });

  it("sin cupo: dice la causa en formal", async () => {
    response = () => json({ fund_plan: fp({ available: 0, occupied: 10, connected_count: 8, reserved_invites_count: 2 }) });
    renderIt();
    expect(await screen.findByText("Alcanzó el máximo de startups conectadas de su plan. Comuníquese con CloudValley.")).toBeInTheDocument();
  });

  it("por vencer: fecha y qué pasa después, sin urgencia", async () => {
    response = () => json({ fund_plan: fp({ state: "expiring", plan_valid_until: "2026-11-25" }) });
    renderIt();
    expect(await screen.findByText(/El plan de su fondo vence el 25 de noviembre de 2026\. Después no podrá conectar nuevas startups; lo ya compartido seguirá visible en solo lectura\./)).toBeInTheDocument();
  });

  it("vencido: texto formal con la dirección para renovar", async () => {
    response = () => json({ fund_plan: fp({ state: "expired", plan_valid_until: "2026-10-31" }) });
    renderIt();
    expect(await screen.findByText("El plan de su fondo está vencido.")).toBeInTheDocument();
    expect(screen.getByText(/Puede seguir viendo lo ya compartido, pero no conectar nuevas startups\. Para renovarlo, escriba a team@cloudvalley\.vc\./)).toBeInTheDocument();
  });

  it("not_configured: no muestra cupos inventados", async () => {
    response = () => json({ fund_plan: fp({ state: "not_configured", plan: null, connection_cap: null, connected_count: null, reserved_invites_count: null, occupied: null, available: null }) });
    renderIt();
    expect(await screen.findByText("Su fondo todavía no tiene un plan configurado.")).toBeInTheDocument();
    expect(screen.getByText("Sin datos de cupos")).toBeInTheDocument();
    expect(screen.queryByText(/Cupos:/)).not.toBeInTheDocument();
  });

  it("un tope de 0 se muestra como 0, no como sin definir", async () => {
    response = () => json({ fund_plan: fp({ connection_cap: 0, connected_count: 0, reserved_invites_count: 0, occupied: 0, available: 0 }) });
    renderIt();
    expect(await screen.findByText("Cupos: 0 de 0, 0 reservados por invitaciones")).toBeInTheDocument();
  });

  it("el dueño ve el botón de contacto con asunto del fondo; el miembro solo lee y ve la dirección", async () => {
    renderIt();
    const link = await screen.findByRole("link", { name: /Comunicarse con CloudValley/ });
    expect(link).toHaveAttribute("href", `mailto:team@cloudvalley.vc?subject=${encodeURIComponent("Plan del fondo: Fondo Norte")}`);
  });

  it("miembro: lectura de cupos, sin botón, y aclara que los gestiona el dueño", async () => {
    response = () => json({ fund_plan: fp({ can_manage: false }) });
    renderIt();
    expect(await screen.findByText("Los cupos y el plan los gestiona el dueño de su fondo.")).toBeInTheDocument();
    expect(screen.getByText("Cupos: 3 de 10, 2 reservados por invitaciones")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Comunicarse con CloudValley/ })).not.toBeInTheDocument();
    expect(screen.getByText("team@cloudvalley.vc")).toBeInTheDocument();
  });

  it("falla de verificación del servidor (check_failed): no afirma bloqueo", async () => {
    response = () => json({ fund_plan: fp({ state: "check_failed", plan: null, connection_cap: null }) });
    renderIt();
    expect(await screen.findByText(/No pudimos verificar el plan de su fondo ahora/)).toBeInTheDocument();
    expect(screen.queryByText(/Alcanzó el máximo|vencido/)).not.toBeInTheDocument();
  });

  it("un error de carga muestra el aviso formal con Reintentar", async () => {
    response = () => json({}, 403);
    renderIt();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No pudimos cargar el plan de su fondo.");
    expect(alert).toHaveTextContent("solicite acceso al dueño de su fondo");
    response = () => json({ fund_plan: fp() });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Su plan está vigente.")).toBeInTheDocument();
  });
});
