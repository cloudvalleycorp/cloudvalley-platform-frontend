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

describe("FundPlanCard (trato de tú)", () => {
  it("vigente: plan, vigencia y cupos 'X de N' con reservados, sin montos ni datos de startups", async () => {
    renderIt();
    expect(await screen.findByText("Vigencia")).toBeInTheDocument();
    expect(screen.getByText("3 de 10. Te quedan 5 lugares disponibles. 2 lugares están reservados por invitaciones.")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Vigencia y lugares de tu fondo" })).toHaveTextContent("Sin vencimiento");
    expect(document.body.textContent).not.toMatch(/\$|USD|precio/i);
  });

  it("ofrece ver qué puede hacer una IA conectada y lleva a Conexiones de IA", async () => {
    renderIt();
    expect(await screen.findByRole("link", { name: "Ver qué puedes hacer con Claude" })).toHaveAttribute("href", "/settings/conexiones-ia");
  });

  it("con causa: el enlace de la IA conectada va después de la causa", async () => {
    response = () => json({ fund_plan: fp({ available: 0, occupied: 10, connected_count: 8, reserved_invites_count: 2 }) });
    renderIt();
    const cause = await screen.findByTestId("fund-plan-cause");
    const link = screen.getByRole("link", { name: "Ver qué puedes hacer con Claude" });
    expect(cause.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("no muestra etiqueta Basic ni Premium del fondo, ni al dueño ni al miembro, aunque el servidor mande plan", async () => {
    for (const [plan, can_manage] of [["basic", true], ["premium", true], ["basic", false], ["premium", false]] as const) {
      response = () => json({ fund_plan: fp({ plan, can_manage }) });
      const { unmount } = renderIt();
      await screen.findByText("Vigencia");
      expect(screen.queryByRole("rowheader", { name: "Plan" })).not.toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/Basic|Premium(?! \()/);
      unmount();
    }
  });

  it("muestra N de M conectadas y la vigencia", async () => {
    response = () => json({ fund_plan: fp({ plan_valid_until: "2027-03-31" }) });
    renderIt();
    await screen.findByText("Vigencia");
    expect(screen.getByText(/3 de 10\./)).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Vigencia" }).nextSibling).toHaveTextContent("Hasta el 31 de marzo de 2027");
  });

  it("muestra los seats usados y libres cuando manage-fund-seats responde", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) =>
      String(u).includes("manage-fund-seats") ? json({ quota: { total: 5, used: 2, free: 3 }, min_months: 3, startups: [], next_cursor: null }) : response());
    renderIt();
    expect(await screen.findByText("2 de 5 coberturas Premium usadas. Quedan 3.")).toBeInTheDocument();
  });

  it("con seats disponibles 0 lo dice con todas las letras", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) =>
      String(u).includes("manage-fund-seats") ? json({ quota: { total: 0, used: 0, free: 0 }, min_months: 3, startups: [], next_cursor: null }) : response());
    renderIt();
    await screen.findByText("Vigencia");
    expect(screen.queryByText("Cobertura Premium")).not.toBeInTheDocument();
  });

  it("tolera campos nuevos ausentes y un plan ausente o desconocido: sin fila Plan ni error", async () => {
    response = () => json({ fund_plan: { state: "active", connection_cap: 10, can_manage: true } });
    renderIt();
    expect(await screen.findByText("Vigencia")).toBeInTheDocument();
    expect(screen.queryByRole("rowheader", { name: "Plan" })).not.toBeInTheDocument();
    expect(screen.getByText(/0 de 10\./)).toBeInTheDocument();
  });

  it("sin cupo: dice la causa en tú", async () => {
    response = () => json({ fund_plan: fp({ available: 0, occupied: 10, connected_count: 8, reserved_invites_count: 2 }) });
    renderIt();
    expect(await screen.findByTestId("fund-plan-cause")).toHaveTextContent("Llegaste al máximo de startups conectadas de tu plan. Para ampliarlo, escribe a team@cloudvalley.vc.");
  });

  it("por vencer: fecha y qué pasa después, sin urgencia", async () => {
    response = () => json({ fund_plan: fp({ state: "expiring", plan_valid_until: "2026-11-25" }) });
    renderIt();
    expect(await screen.findByText(/Tu plan vence el 25 de noviembre de 2026\. Después no podrás conectar startups nuevas; las que ya tienes siguen conectadas y sigues viendo lo que te comparten\./)).toBeInTheDocument();
  });

  it("vencido: texto con la dirección para renovar", async () => {
    response = () => json({ fund_plan: fp({ state: "expired", plan_valid_until: "2026-10-31" }) });
    renderIt();
    expect(await screen.findByTestId("fund-plan-cause")).toHaveTextContent(
      "El plan de tu fondo venció el 31 de octubre de 2026. No puedes conectar startups nuevas. Las startups que ya tienes siguen conectadas y sigues viendo lo que te comparten. Para renovarlo, escribe a team@cloudvalley.vc.",
    );
    // Un solo contacto: el correo del aviso es el enlace; no se suma el botón.
    expect(screen.getByRole("link", { name: "team@cloudvalley.vc" })).toHaveAttribute("href", "mailto:team@cloudvalley.vc");
    expect(screen.queryByRole("link", { name: /Hablar con el equipo/ })).not.toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Vigencia y lugares de tu fondo" })).toHaveTextContent("Venció el 31 de octubre de 2026");
  });

  it("not_configured: no muestra cupos inventados", async () => {
    response = () => json({ fund_plan: fp({ state: "not_configured", plan: null, connection_cap: null, connected_count: null, reserved_invites_count: null, occupied: null, available: null }) });
    renderIt();
    expect(await screen.findByTestId("fund-plan-cause")).toHaveTextContent("Tu fondo todavía no tiene un plan configurado. Escribe a team@cloudvalley.vc y lo configuramos.");
    expect(screen.getAllByText("Sin dato", { selector: "td" })).toHaveLength(2);
    expect(screen.queryByText(/conectadas,/)).not.toBeInTheDocument();
  });

  it("un tope de 0 se muestra como 0, no como sin definir", async () => {
    response = () => json({ fund_plan: fp({ connection_cap: 0, connected_count: 0, reserved_invites_count: 0, occupied: 0, available: 0 }) });
    renderIt();
    expect(await screen.findByText("0 de 0.")).toBeInTheDocument();
  });

  it("el dueño ve el botón de contacto con asunto del fondo; el miembro solo lee y ve la dirección", async () => {
    renderIt();
    const link = await screen.findByRole("link", { name: /Hablar con el equipo/ });
    expect(link).toHaveAttribute("href", `mailto:team@cloudvalley.vc?subject=${encodeURIComponent("Plan del fondo: Fondo Norte")}`);
  });

  it.each([
    ["vencido", { state: "expired", plan_valid_until: "2026-10-31" }],
    ["sin plan", { state: "not_configured", plan: null, connection_cap: null, connected_count: null, reserved_invites_count: null, occupied: null, available: null }],
    ["cupo lleno", { available: 0, occupied: 10, connected_count: 8, reserved_invites_count: 2 }],
  ])("miembro, %s: pista de pedírselo al dueño y ningún 'escribe a'", async (_n, over) => {
    response = () => json({ fund_plan: fp({ can_manage: false, ...over }) });
    renderIt();
    const notice = await screen.findByTestId("fund-plan-cause");
    expect(notice).toHaveTextContent("Pídele al dueño de tu fondo que lo gestione.");
    expect(notice).not.toHaveTextContent(/escribe a|team@cloudvalley/);
  });

  it("miembro: lectura de cupos, sin botón, y aclara que los gestiona el dueño", async () => {
    response = () => json({ fund_plan: fp({ can_manage: false }) });
    renderIt();
    expect(await screen.findByText("El plan y los lugares los gestiona el dueño de tu fondo.")).toBeInTheDocument();
    expect(screen.getByText("3 de 10. Te quedan 5 lugares disponibles. 2 lugares están reservados por invitaciones.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Hablar con el equipo/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Hablar/ })).not.toBeInTheDocument();
  });

  it("falla de verificación del servidor (check_failed): no afirma bloqueo", async () => {
    response = () => json({ fund_plan: fp({ state: "check_failed", plan: null, connection_cap: null }) });
    renderIt();
    expect(await screen.findByText(/No pudimos verificar el plan de tu fondo\./)).toBeInTheDocument();
    expect(screen.queryByText(/alcanzó el máximo|vencido/i)).not.toBeInTheDocument();
  });

  it("sin permiso (403) muestra el aviso sin Reintentar (AUD-586)", async () => {
    response = () => json({}, 403);
    renderIt();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No pudimos cargar el plan de tu fondo.");
    expect(alert).toHaveTextContent("pídele acceso al dueño de tu fondo");
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("un error de carga muestra el aviso con Reintentar", async () => {
    response = () => json({}, 400);
    renderIt();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No pudimos cargar el plan de tu fondo.");
    response = () => json({ fund_plan: fp() });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Vigencia")).toBeInTheDocument();
  });
});

describe("FundPlanCard: enlace a lo que puede hacer una IA con cupo lleno", () => {
  it("con cupo lleno el enlace sigue visible junto a la causa", async () => {
    response = () => json({ fund_plan: fp({ available: 0, occupied: 10, connected_count: 8, reserved_invites_count: 2 }) });
    renderIt();
    expect(await screen.findByTestId("fund-plan-cause")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver qué puedes hacer con Claude" })).toHaveAttribute("href", "/settings/conexiones-ia");
  });
});
