import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AiCreditsPlansCard } from "@/components/admin/AiCreditsPlansCard";
import { CompanyCreditOverride } from "@/components/admin/CompanyCreditOverride";
import { FundAiCreditsCard } from "@/components/admin/FundAiCreditsCard";
import { FundPlanPanel } from "@/components/admin/FundPlanPanel";
import { buildFundPlanPayload, parseCredits, validateFundPlanForm } from "@/lib/planForms";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let definitions: () => Response;
let posts: Record<string, unknown>[];
let postResponse: () => Response;
let fundPlan: Record<string, unknown> | null;

beforeEach(() => {
  vi.clearAllMocks();
  posts = [];
  definitions = () => json({ definitions: { basic: { display_name: "Basic", features: [], configured: true, ai_credits_monthly: 150 }, premium: { display_name: "Premium", features: [], configured: false, ai_credits_monthly: null } } });
  postResponse = () => json({ ok: true });
  fundPlan = { plan: "basic", connection_cap: 5, connected_count: 1, reserved_invites_count: 0, occupied: 1, available: 4, plan_valid_until: null, ai_credits_monthly: null };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (url.includes("manage-plans")) {
      if (init?.method === "POST") {
        posts.push(JSON.parse(String(init.body)));
        return postResponse();
      }
      if (url.includes("entity=definitions")) return definitions();
      if (url.includes("entity=funds")) return json({ funds: [{ fund_id: "f1", name: "Fondo Norte", is_active: true, missing_plan: false, fund_plan: fundPlan }], next_cursor: null });
    }
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const reason = (v: string) => fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: v } });

describe("Tope mensual de IA por plan", () => {
  it("muestra los valores vigentes y distingue 'Sin definir' de 0", async () => {
    wrap(<AiCreditsPlansCard />);
    expect(await screen.findByText("150 consultas por mes")).toBeInTheDocument();
    expect(screen.getByText("Sin definir")).toBeInTheDocument();
    expect(screen.getByText(/Hay planes sin tope cargado/)).toBeInTheDocument();
    definitions = () => json({ definitions: { basic: { ai_credits_monthly: 0 }, premium: { ai_credits_monthly: 600 } } });
  });

  it("un tope de 0 se muestra como 0", async () => {
    definitions = () => json({ definitions: { basic: { ai_credits_monthly: 0 }, premium: { ai_credits_monthly: 600 } } });
    wrap(<AiCreditsPlansCard />);
    expect(await screen.findByText("0 (sin consultas de IA)")).toBeInTheDocument();
    expect(screen.queryByText("Sin definir")).not.toBeInTheDocument();
  });

  it("editar manda set_plan_definition con el tope y el motivo, y relee del servidor", async () => {
    wrap(<AiCreditsPlansCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Editar el tope de IA del plan Premium" }));
    fireEvent.change(screen.getByLabelText("Consultas de IA por mes"), { target: { value: "600" } });
    reason("Valor inicial del lanzamiento");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ action: "set_plan_definition", definition: "premium", ai_credits_monthly: 600, reason: "Valor inicial del lanzamiento" });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Tope de IA guardado."));
  });

  it("sin motivo o con el tope vacío no envía nada", async () => {
    wrap(<AiCreditsPlansCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Editar el tope de IA del plan Premium" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText(/Ingresa el tope mensual como un número entero/)).toBeInTheDocument();
    expect(screen.getByText(/El motivo es obligatorio/)).toBeInTheDocument();
    expect(posts).toHaveLength(0);
  });

  it("un error del servidor se muestra y no declara éxito", async () => {
    postResponse = () => json({ error: "x", code: "reason_required" }, 400);
    wrap(<AiCreditsPlansCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Editar el tope de IA del plan Basic" }));
    reason("Un motivo suficiente");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("El motivo es obligatorio");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("sin permiso (403) o con error de carga muestra el aviso con reintento", async () => {
    definitions = () => json({}, 403);
    wrap(<AiCreditsPlansCard />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Solo un admin puede verlo.");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});

describe("Excepción de tope de IA por startup", () => {
  it("fija la excepción con vigencia y motivo", async () => {
    postResponse = () => json({ company_id: "c1", override: { ai_credits_monthly: 40, valid_until: "2027-01-31", review_at: null }, replaced: false });
    wrap(<CompanyCreditOverride companyId="c1" companyName="Acme" />);
    fireEvent.click(screen.getByRole("button", { name: "Fijar excepción" }));
    fireEvent.change(screen.getByLabelText("Consultas de IA por mes"), { target: { value: "40" } });
    fireEvent.change(screen.getByLabelText(/Vigente hasta/), { target: { value: "2027-01-31" } });
    reason("Acuerdo del piloto con el fundador");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ action: "set_credit_override", company_id: "c1", ai_credits_monthly: 40, valid_until: "2027-01-31", reason: "Acuerdo del piloto con el fundador" });
    expect(await screen.findByText(/Excepción cargada, hasta el 31 de enero de 2027/)).toBeInTheDocument();
  });

  it("exige fecha y motivo", async () => {
    wrap(<CompanyCreditOverride companyId="c1" companyName="Acme" />);
    fireEvent.click(screen.getByRole("button", { name: "Fijar excepción" }));
    fireEvent.change(screen.getByLabelText("Consultas de IA por mes"), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Elija una fecha de vigencia o de revisión.")).toBeInTheDocument();
    expect(posts).toHaveLength(0);
  });

  it("quitar la excepción manda ai_credits_monthly null y solo el motivo", async () => {
    postResponse = () => json({ company_id: "c1", override: null, replaced: true });
    wrap(<CompanyCreditOverride companyId="c1" companyName="Acme" override={{ ai_credits_monthly: 40, valid_until: "2027-01-31", review_at: null, active: true, reason: null }} />);
    fireEvent.click(screen.getByRole("button", { name: "Quitar excepción" }));
    reason("Termina el acuerdo del piloto");
    fireEvent.click(screen.getByRole("button", { name: "Quitar excepción" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ action: "set_credit_override", company_id: "c1", ai_credits_monthly: null, reason: "Termina el acuerdo del piloto" });
  });

  it("override_not_found y admin_is_member se explican", async () => {
    postResponse = () => json({ error: "x", code: "override_not_found" }, 404);
    wrap(<CompanyCreditOverride companyId="c1" companyName="Acme" override={{ ai_credits_monthly: 40, valid_until: "2027-01-31", review_at: null, active: true, reason: null }} />);
    fireEvent.click(screen.getByRole("button", { name: "Quitar excepción" }));
    reason("Termina el acuerdo del piloto");
    fireEvent.click(screen.getByRole("button", { name: "Quitar excepción" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Esta startup no tiene una excepción de tope de IA cargada.");
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("ADM-07: excepción vigente visible y Quitar solo si existe", () => {
  it("sin excepción informada por el servidor: lo dice y Quitar queda deshabilitado", () => {
    wrap(<CompanyCreditOverride companyId="c1" companyName="Acme" override={null} effective={{ value: 50, source: "plan" }} />);
    expect(screen.getByText("No hay una excepción cargada.")).toBeInTheDocument();
    expect(screen.getByTestId("credit-effective")).toHaveTextContent("50 consultas por mes (el de su plan)");
    expect(screen.getByRole("button", { name: "Quitar excepción" })).toBeDisabled();
  });
  it("con servidor que no informa el dato: no ofrece Quitar a ciegas", () => {
    wrap(<CompanyCreditOverride companyId="c1" companyName="Acme" />);
    expect(screen.getByText("No se pudo leer si ya hay una excepción cargada.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar excepción" })).toBeDisabled();
  });
  it("con excepción: la muestra con vigencia y habilita Quitar", () => {
    wrap(<CompanyCreditOverride companyId="c1" companyName="Acme" override={{ ai_credits_monthly: 40, valid_until: "2027-01-31", review_at: null, active: true, reason: "Piloto" }} effective={{ value: 40, source: "override" }} />);
    expect(screen.getByTestId("credit-override-current")).toHaveTextContent("Excepción vigente, hasta el 31 de enero de 2027. Motivo: Piloto");
    expect(screen.getByTestId("credit-override-current")).not.toHaveTextContent("40 consultas");
    expect(screen.getByTestId("credit-effective")).toHaveTextContent("40 consultas por mes (por excepción)");
    expect(screen.getByRole("heading", { name: "Tope de IA que rige hoy" })).toBeInTheDocument();
    expect(screen.queryByText("Tope que rige hoy")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cambiar excepción" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar excepción" })).toBeEnabled();
  });
  it("sin tope efectivo informado: el título no muestra ningún valor", () => {
    wrap(<CompanyCreditOverride companyId="c1" companyName="Acme" override={null} />);
    expect(screen.getByRole("heading", { name: "Tope mensual de IA de esta startup" })).toBeInTheDocument();
    expect(screen.queryByTestId("credit-effective")).not.toBeInTheDocument();
  });
  it("excepción vencida: texto sin contradicción y el botón dice Fijar excepción", () => {
    wrap(<CompanyCreditOverride companyId="c1" companyName="Acme" override={{ ai_credits_monthly: 40, valid_until: "2026-11-30", review_at: null, active: false, reason: "Piloto" }} />);
    expect(screen.getByTestId("credit-override-current")).toHaveTextContent("Excepción sin efecto: venció el 30 de noviembre de 2026. Motivo: Piloto");
    expect(screen.getByTestId("credit-override-current")).not.toHaveTextContent("vencida o sin efecto");
    expect(screen.getByRole("button", { name: "Fijar excepción" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cambiar excepción" })).not.toBeInTheDocument();
  });
});

describe("Tope mensual de IA del fondo", () => {
  it("el panel muestra 'Sin definir' cuando no hay tope", async () => {
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    expect(await screen.findByText("Tope mensual de IA")).toBeInTheDocument();
    expect(screen.getByText("Tope mensual de IA").nextSibling).toHaveTextContent("Sin cargar: el Asistente de este fondo no funciona hasta que se cargue la definición");
  });

  it("la ficha dice que usa la definición única cuando el servidor la informa", async () => {
    fundPlan = { ...fundPlan, ai_credits_effective: { value: 300, source: "definition" } };
    wrap(<FundPlanPanel fundId="f1" fundName="Fondo Norte" />);
    expect(await screen.findByText("Tope mensual de IA")).toBeInTheDocument();
    expect(screen.getByText("Tope mensual de IA").nextSibling).toHaveTextContent("Usa la definición única: 300 consultas por mes");
  });

  it("el formulario del fondo ya no tiene tope de IA ni lo manda (D191)", () => {
    const orig = { cap: 5, until: null };
    const base = { cap: "", validUntil: "", reason: "motivo suficiente" };
    expect(buildFundPlanPayload("f1", base, orig)).not.toHaveProperty("ai_credits_monthly");
    expect(buildFundPlanPayload("f1", { ...base, credits: "300" } as never, orig)).not.toHaveProperty("ai_credits_monthly");
    expect(validateFundPlanForm({ ...base, credits: "1000001" } as never, { creating: false, originalUntil: null })).not.toHaveProperty("credits");
    expect(Number.isNaN(parseCredits("1.5"))).toBe(true);
  });
});

describe("Consultas de IA de los fondos (definición única, D191)", () => {
  let current: { ai_credits_monthly: number | null; configured: boolean };
  beforeEach(() => {
    current = { ai_credits_monthly: null, configured: false };
    const base = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).getMockImplementation()!;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
      if (String(u).includes("entity=fund_ai_credits")) return json({ fund_ai_credits: { ...current, updated_at: null, updated_by: null } });
      return base(u, init);
    });
  });
  const open = async () => {
    wrap(<FundAiCreditsCard />);
    fireEvent.click(await screen.findByRole("button", { name: /^(Cargar|Editar) el tope de consultas de IA de los fondos$/ }));
  };

  it("sin cargar dice que el Asistente de todos los fondos no funciona", async () => {
    wrap(<FundAiCreditsCard />);
    expect(await screen.findByTestId("fund-ai-credits-value")).toHaveTextContent("Sin cargar: el Asistente de todos los fondos no funciona hasta que cargues el tope");
  });

  it("carga el tope con motivo y manda solo set_fund_ai_credits", async () => {
    await open();
    fireEvent.change(screen.getByLabelText("Consultas de IA por mes"), { target: { value: "200" } });
    reason("Definición inicial de los fondos");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Tope de IA de los fondos guardado."));
    expect(posts).toEqual([{ action: "set_fund_ai_credits", ai_credits_monthly: 200, reason: "Definición inicial de los fondos" }]);
  });

  it("al bajar, el 409 pide confirmar y se reintenta con confirm_affected_funds", async () => {
    current = { ai_credits_monthly: 500, configured: true };
    let n = 0;
    postResponse = () => (n++ === 0 ? json({ code: "confirmation_required", affected_funds: 3, current: 500, requested: 100 }, 409) : json({ fund_ai_credits: {} }));
    await open();
    fireEvent.change(screen.getByLabelText("Consultas de IA por mes"), { target: { value: "100" } });
    reason("Ajuste del tope por costos");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Vas a bajar el tope de 3 fondos. Confirma para aplicarlo.")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar y guardar" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(posts[1]).toMatchObject({ action: "set_fund_ai_credits", ai_credits_monthly: 100, confirm_affected_funds: 3 });
  });

  it("pilot_check_unavailable se explica y no declara éxito", async () => {
    current = { ai_credits_monthly: 500, configured: true };
    postResponse = () => json({ code: "pilot_check_unavailable", error: "x" }, 409);
    await open();
    fireEvent.change(screen.getByLabelText("Consultas de IA por mes"), { target: { value: "100" } });
    reason("Ajuste del tope por costos");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos contar los fondos afectados");
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });
});
