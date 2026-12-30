import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CompanyPlanPanel } from "@/components/admin/CompanyPlanPanel";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const source = {
  source_id: "s1", plan: "premium", payer_type: "granted", payer_fund_id: null, valid_until: "2027-01-31",
  review_at: "2026-12-15", status: "active", reason: "Piloto acordado con el equipo", created_by: "a", created_at: null,
};
const company = {
  company_id: "c1", name: "Acme", is_active: true, missing_plan: false,
  effective: { tier: "premium", state: "active", payer_type: "granted", payer_fund_id: null, valid_until: "2027-01-31" },
  sources: [source],
};

let current: Record<string, unknown>;
let posts: Record<string, unknown>[];
let postResponse: () => Response;

beforeEach(() => {
  vi.clearAllMocks();
  current = company;
  posts = [];
  postResponse = () => json({ company_id: "c1", source }, 200);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (url.includes("manage-plans")) {
      if (init?.method === "POST") {
        posts.push(JSON.parse(String(init.body)));
        return postResponse();
      }
      return json({ companies: [current], next_cursor: null });
    }
    if (url.includes("list-funds")) return json({ funds: [{ fund_id: "f1", name: "Fondo Norte", is_active: true }] });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

const renderPanel = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CompanyPlanPanel companyId="c1" companyName="Acme" />
    </QueryClientProvider>,
  );

function choose(triggerName: RegExp | string, optionName: RegExp | string) {
  const trigger = screen.getByRole("combobox", { name: triggerName });
  fireEvent.keyDown(trigger, { key: "Enter" });
  fireEvent.click(screen.getByRole("option", { name: optionName }));
}

const typeReason = (text: string) => fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: text } });

describe("CompanyPlanPanel", () => {
  it("lee el plan de la startup de manage-plans y muestra plan efectivo, origen, vigencia y motivo", async () => {
    renderPanel();
    expect(await screen.findByText(/Premium, vigente\. Quién paga: CloudValley \(acceso liberado\)\. Hasta el 31 de enero de 2027\./)).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Planes de Acme" });
    expect(screen.getByRole("heading", { name: "Plan que rige hoy" })).toBeInTheDocument();
    expect(screen.getByText(/Si hay más de un plan activo, rige el más alto/)).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "Revisar el" })).toBeInTheDocument();
    expect(screen.queryByText(/fuente/i)).not.toBeInTheDocument();
    expect(within(table).getByText("Acceso liberado")).toBeInTheDocument();
    expect(within(table).getByText("Piloto acordado con el equipo")).toBeInTheDocument();
    expect(within(table).getByText("15 de diciembre de 2026")).toBeInTheDocument();
    const url = String((fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.find((c) => String(c[0]).includes("manage-plans"))![0]);
    expect(url).toContain("entity=companies");
    expect(url).toContain("company_id=c1");
  });

  it("sin plan cargado lo dice y se trata como Basic", async () => {
    current = { ...company, sources: [], missing_plan: true, effective: { tier: "basic", state: "active", payer_type: "none", payer_fund_id: null, valid_until: null } };
    renderPanel();
    expect(await screen.findByText(/no tiene un plan cargado/)).toBeInTheDocument();
    expect(screen.getByText("Esta startup no tiene planes cargados. Usa Agregar plan para cargar el primero.")).toBeInTheDocument();
    expect(screen.getByText(/Quién paga: sin pagador/)).toBeInTheDocument();
  });

  it("sin permiso (403) muestra el aviso sin Reintentar (AUD-586)", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json({}, 403));
    renderPanel();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No pudimos cargar el plan de la startup.");
    expect(alert).toHaveTextContent("Solo un admin puede verlo.");
    expect(within(alert).queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("conceder sin motivo no envía nada y marca el campo", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Agregar plan/ }));
    choose("Plan", "Premium");
    choose("Quién paga", "Acceso liberado");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText(/El motivo es obligatorio/)).toBeInTheDocument();
    expect(screen.getByText("Un acceso liberado necesita una fecha de revisión.")).toBeInTheDocument();
    expect(screen.getByText("Premium necesita una vigencia o que confirmes que no vence.")).toBeInTheDocument();
    expect(posts).toHaveLength(0);
  });

  it("conceder Premium liberado manda el contrato exacto y después relee el plan del servidor", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Agregar plan/ }));
    choose("Plan", "Premium");
    choose("Quién paga", "Acceso liberado");
    choose("Vigencia", "Sin vencimiento");
    fireEvent.change(screen.getByLabelText(/Fecha de revisión/), { target: { value: "2026-12-20" } });
    typeReason("Acuerdo del piloto por un mes");
    expect(screen.getByText(/Vas a guardar: Acme, plan Premium, paga CloudValley \(acceso liberado\), sin vencimiento\./)).toBeInTheDocument();
    const reads = () => (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter((c) => String(c[0]).includes("manage-plans") && !(c[1] as RequestInit | undefined)?.method).length;
    const before = reads();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({
      action: "grant_source", company_id: "c1", plan: "premium", payer_type: "granted", no_expiry: true,
      review_at: "2026-12-20", reason: "Acuerdo del piloto por un mes",
    });
    expect(typeof posts[0].request_id).toBe("string");
    expect(posts[0]).not.toHaveProperty("payer_fund_id");
    expect(posts[0]).not.toHaveProperty("valid_until");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Plan agregado."));
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
  });

  it("sin pagador, el resumen dice 'sin pagador' y no 'paga sin pagador'", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Agregar plan/ }));
    choose("Plan", "Basic");
    choose("Quién paga", "Sin pagador");
    const summary = screen.getByText(/Vas a guardar:/);
    expect(summary).toHaveTextContent("plan Basic, sin pagador,");
    expect(summary).not.toHaveTextContent("paga sin pagador");
  });

  it("el pagador 'Un fondo' no se ofrece al agregar un plan, ni en Basic ni en Premium", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Agregar plan/ }));
    for (const plan of ["Basic", "Premium"]) {
      choose("Plan", plan);
      fireEvent.keyDown(screen.getByRole("combobox", { name: "Quién paga" }), { key: "Enter" });
      expect(screen.queryByRole("option", { name: "Un fondo" })).not.toBeInTheDocument();
      expect(screen.getByRole("option", { name: "Acceso liberado" })).toBeInTheDocument();
      fireEvent.keyDown(screen.getByRole("option", { name: "Acceso liberado" }), { key: "Escape" });
    }
    expect(screen.queryByRole("combobox", { name: "Fondo que paga" })).not.toBeInTheDocument();
  });

  it("un plan heredado pagada por un fondo se sigue mostrando y su edición no manda payer_type ni payer_fund_id", async () => {
    current = {
      ...company,
      effective: { ...company.effective, payer_type: "fund", payer_fund_id: "f1" },
      sources: [{ ...source, payer_type: "fund", payer_fund_id: "f1" }],
    };
    renderPanel();
    expect((await screen.findAllByText(/Fondo Norte/)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /Editar el plan/ }));
    fireEvent.change(screen.getByLabelText(/Fecha de revisión/), { target: { value: "2026-12-30" } });
    typeReason("Corrijo la fecha de revisión");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).not.toHaveProperty("payer_type");
    expect(posts[0]).not.toHaveProperty("payer_fund_id");
  });

  it("si el servidor rechaza con 400 fund_payer_not_allowed lo informa sin éxito falso", async () => {
    postResponse = () => json({ error: "no", code: "fund_payer_not_allowed" }, 400);
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Agregar plan/ }));
    choose("Plan", "Premium");
    choose("Quién paga", "La startup");
    choose("Vigencia", "Sin vencimiento");
    typeReason("Pago confirmado a mano");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(await screen.findByRole("alert")).toHaveTextContent("Un fondo ya no puede pagar el plan de una startup.");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("Premium no ofrece 'Sin pagador'", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Agregar plan/ }));
    choose("Plan", "Premium");
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Quién paga" }), { key: "Enter" });
    expect(screen.queryByRole("option", { name: "Sin pagador" })).not.toBeInTheDocument();
  });

  it("actualizar manda solo lo que cambió, más el motivo", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Editar el plan Premium de Acme/ }));
    fireEvent.change(screen.getByLabelText(/Vigente hasta/), { target: { value: "2027-02-28" } });
    typeReason("Extensión por un mes acordada");
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ action: "update_source", company_id: "c1", source_id: "s1", valid_until: "2027-02-28", reason: "Extensión por un mes acordada" });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Plan actualizado."));
  });

  it("suspender exige motivo y manda status suspended; no dice 'suspendida' hasta que el servidor responde", async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Suspender el plan Premium de Acme/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent("lo puedes reactivar");
    expect(screen.getByRole("dialog")).not.toHaveTextContent("la puedes reactivar");
    fireEvent.click(screen.getByRole("button", { name: "Suspender plan" }));
    expect(await screen.findByText(/El motivo es obligatorio/)).toBeInTheDocument();
    expect(posts).toHaveLength(0);
    typeReason("Pago no confirmado");
    fireEvent.click(screen.getByRole("button", { name: "Suspender plan" }));
    await waitFor(() => expect(posts).toEqual([{ action: "update_source", company_id: "c1", source_id: "s1", status: "suspended", reason: "Pago no confirmado" }]));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Plan suspendido."));
  });

  it("un error del servidor se muestra en el diálogo, no cierra y no declara éxito", async () => {
    postResponse = () => json({ error: "x", code: "admin_is_member" }, 403);
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Suspender el plan Premium de Acme/ }));
    typeReason("Pago no confirmado");
    fireEvent.click(screen.getByRole("button", { name: "Suspender plan" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No puedes modificar el plan de una startup de la que eres miembro. Pídele a otro admin.");
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("un 400 con el mensaje del servidor lo muestra en español", async () => {
    postResponse = () => json({ error: "valid_until no puede estar en el pasado", code: "validation_error" }, 400);
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Suspender el plan Premium de Acme/ }));
    typeReason("Pago no confirmado");
    fireEvent.click(screen.getByRole("button", { name: "Suspender plan" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("valid_until no puede estar en el pasado");
  });

  it("no permite enviar dos veces mientras guarda", async () => {
    let release: (r: Response) => void = () => {};
    postResponse = () => json({}, 200);
    vi.spyOn(globalThis, "fetch").mockImplementation((u, init) => {
      const url = String(u);
      if (url.includes("manage-plans") && init?.method === "POST") {
        posts.push(JSON.parse(String(init.body)));
        return new Promise<Response>((r) => (release = r));
      }
      if (url.includes("manage-plans")) return Promise.resolve(json({ companies: [current], next_cursor: null }));
      return Promise.resolve(json({ funds: [] }));
    });
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Suspender el plan Premium de Acme/ }));
    typeReason("Pago no confirmado");
    const btn = screen.getByRole("button", { name: "Suspender plan" });
    fireEvent.click(btn);
    await waitFor(() => expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "Guardando…" }));
    expect(posts).toHaveLength(1);
    release(json({ company_id: "c1", source }));
  });
});
