import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { FundSeatsSection } from "@/components/seats/FundSeatsSection";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
type Call = { url: string; method: string; body: Record<string, unknown> | null };
let calls: Call[];
let list: () => Response;
let post: (body: Record<string, unknown>) => Response;
let plan: () => Response;

const startup = (over: Record<string, unknown> = {}) => ({ company_id: "c1", company_name: "Acme", connection_status: "connected", via: null, seat: null, ...over });
const seat = (over: Record<string, unknown> = {}) => ({ status: "active", assigned_at: "2026-09-01T10:00:00+00:00", min_until: "2026-12-01T00:00:00+00:00", can_release: false, ...over });
const body = (startups: unknown[], quota = { total: 3, used: 1, free: 2 }) => ({ quota, min_months: 3, startups, next_cursor: null });

beforeEach(() => {
  vi.clearAllMocks();
  calls = [];
  list = () => json(body([startup()]));
  post = () => json({ seat: {} });
  plan = () => json({});
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const method = init?.method ?? "GET";
    const parsed = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push({ url: String(u), method, body: parsed });
    if (String(u).includes("/get-plan")) return plan();
    return method === "POST" ? post(parsed as Record<string, unknown>) : list();
  });
});
afterEach(() => vi.restoreAllMocks());

const renderIt = (isOwner: boolean, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) =>
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FundSeatsSection isOwner={isOwner} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
/** Como la sección vacía no pinta nada, se espera a que la consulta termine antes de afirmar que no está. */
const renderSettled = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  renderIt(true, client);
  await waitFor(() => expect(client.getQueryState(["fund-seats", "list"])?.status).toBe("success"));
};
const expiredPlan = () => json({ fund_plan: { plan: "basic", plan_valid_until: "2026-10-31", state: "expired", can_manage: true } });
const posts = () => calls.filter((c) => c.method === "POST");
const typeReason = (text: string) => fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: text } });

/** useUnauthorizedRedirect hace recarga completa (window.location.assign): se observa el assign, no el router. */
function stubLocation(pathname: string, search = "") {
  const real = window.location;
  const assign = vi.fn();
  Object.defineProperty(window, "location", { configurable: true, value: { pathname, search, assign } });
  return { assign, restore: () => Object.defineProperty(window, "location", { configurable: true, value: real }) };
}

describe("FundSeatsSection: lectura", () => {
  it("muestra el cupo, el período mínimo y la lista de startups conectadas", async () => {
    renderIt(true);
    expect(await screen.findByText("1 de 3 coberturas Premium usadas. Quedan 2.")).toBeInTheDocument();
    expect(screen.getByText(/período mínimo de 3 meses/)).toBeInTheDocument();
    expect(screen.getByText("Acme")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Asignar cobertura Premium a Acme" })).toBeEnabled();
  });

  it("carga: la sección no se muestra hasta tener datos", async () => {
    renderIt(true);
    expect(screen.queryByRole("heading", { name: "Cobertura Premium" })).toBeNull();
    expect(await screen.findByRole("heading", { name: "Cobertura Premium" })).toBeInTheDocument();
  });

  it("vacío: sin startups conectadas la sección no se muestra", async () => {
    list = () => json(body([]));
    await renderSettled();
    expect(screen.queryByRole("heading", { name: "Cobertura Premium" })).toBeNull();
    expect(screen.queryByRole("button", { name: /seat/i })).toBeNull();
  });

  it("error 503: aviso con Reintentar, sin cupo inventado", async () => {
    list = () => json({ error: "x", code: "temporarily_unavailable" }, 503);
    renderIt(true);
    expect(await screen.findByText("No pudimos cargar la cobertura Premium.")).toBeInTheDocument();
    expect(screen.queryByTestId("seats-summary")).toBeNull();
    list = () => json(body([startup()]));
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Acme")).toBeInTheDocument();
  });

  it("una respuesta fuera de contrato no se toma por un cupo", async () => {
    list = () => json({ algo: 1 });
    renderIt(true);
    expect(await screen.findByText("No pudimos cargar la cobertura Premium.")).toBeInTheDocument();
  });

  it("etiqueta el origen de alta de la startup", async () => {
    list = () => json(body([startup({ via: "fund_link" }), startup({ company_id: "c2", company_name: "Beta", via: "fund_invitation" })]));
    renderIt(true);
    expect(await screen.findByText(/Creada por enlace/)).toBeInTheDocument();
    expect(screen.getByText(/Creada por invitación/)).toBeInTheDocument();
  });
});

describe("FundSeatsSection: cupo 0 y cupo lleno", () => {
  it("cupo 0: la sección no se muestra y no hay forma de asignar", async () => {
    list = () => json(body([startup()], { total: 0, used: 0, free: 0 }));
    await renderSettled();
    expect(screen.queryByRole("heading", { name: "Cobertura Premium" })).toBeNull();
    expect(screen.queryByRole("button", { name: /seat/i })).toBeNull();
    expect(posts()).toHaveLength(0);
  });

  it("cupo 0 con seats ya asignados: el dueño los ve, puede liberarlos y no puede asignar nuevos", async () => {
    list = () =>
      json(
        body(
          [startup({ seat: seat({ can_release: true }) }), startup({ company_id: "c2", company_name: "Beta" })],
          { total: 0, used: 1, free: 0 },
        ),
      );
    renderIt(true);
    expect(await screen.findByRole("heading", { name: "Cobertura Premium" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar cobertura Premium a Acme" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Asignar cobertura Premium a Beta" })).toBeDisabled();
  });

  it("cupo lleno: Asignar deshabilitado con el motivo", async () => {
    list = () => json(body([startup()], { total: 2, used: 2, free: 0 }));
    renderIt(true);
    expect(await screen.findByText(/2 de 2 coberturas Premium usadas\. Quedan 0\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Asignar cobertura Premium a Acme" })).toBeDisabled();
    expect(document.getElementById("seat-hint-c1")).toHaveTextContent("Usaste toda la cobertura Premium");
  });
});

describe("FundSeatsSection: dueño asigna y libera", () => {
  it("asignar pide motivo, manda solo action, company_id y reason y refresca", async () => {
    renderIt(true);
    fireEvent.click(await screen.findByRole("button", { name: "Asignar cobertura Premium a Acme" }));
    fireEvent.click(screen.getByRole("button", { name: "Asignar cobertura Premium" }));
    expect(await screen.findByText(/El motivo es obligatorio/)).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
    typeReason("Acordado con el equipo de la startup");
    list = () => json(body([startup({ seat: seat() })], { total: 3, used: 2, free: 1 }));
    fireEvent.click(screen.getByRole("button", { name: "Asignar cobertura Premium" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobertura Premium asignada."));
    expect(posts()).toHaveLength(1);
    expect(posts()[0].body).toEqual({ action: "assign", company_id: "c1", reason: "Acordado con el equipo de la startup" });
    await waitFor(() => expect(screen.getByTestId("seats-summary")).toHaveTextContent("2 de 3 coberturas Premium usadas. Queda 1."));
  });

  it("doble clic en Asignar manda un solo pedido", async () => {
    let release: (r: Response) => void = () => undefined;
    post = () => {
      throw new Error("no debería llamarse");
    };
    (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(async (u: unknown, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ url: String(u), method, body: init?.body ? JSON.parse(String(init.body)) : null });
      if (method === "POST") return new Promise<Response>((res) => (release = res));
      return list();
    });
    renderIt(true);
    fireEvent.click(await screen.findByRole("button", { name: "Asignar cobertura Premium a Acme" }));
    typeReason("Acordado con el equipo de la startup");
    const confirm = screen.getByRole("button", { name: "Asignar cobertura Premium" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(posts()).toHaveLength(1));
    release(json({ seat: {} }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(posts()).toHaveLength(1);
  });

  it("dentro del período mínimo: Liberar deshabilitado y con la fecha en UTC", async () => {
    list = () => json(body([startup({ seat: seat() })]));
    renderIt(true);
    const btn = await screen.findByRole("button", { name: "Quitar cobertura Premium a Acme" });
    expect(btn).toBeDisabled();
    expect(document.getElementById("seat-hint-c1")).toHaveTextContent("Podrás quitarla desde el 1 de diciembre de 2026 (UTC).");
    expect(screen.getByText(/Período mínimo hasta el 1 de diciembre de 2026 \(UTC\)/)).toBeInTheDocument();
  });

  it("pasado el período mínimo libera con motivo", async () => {
    list = () => json(body([startup({ seat: seat({ can_release: true }) })]));
    renderIt(true);
    fireEvent.click(await screen.findByRole("button", { name: "Quitar cobertura Premium a Acme" }));
    typeReason("La startup ya no lo necesita");
    list = () => json(body([startup()], { total: 3, used: 0, free: 3 }));
    fireEvent.click(screen.getByRole("button", { name: "Quitar cobertura Premium" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cobertura Premium quitada."));
    expect(posts()[0].body).toEqual({ action: "release", company_id: "c1", reason: "La startup ya no lo necesita" });
  });

  it("un solo verbo: 'Quitar cobertura Premium' en el botón, su nombre accesible y el diálogo, sin 'Liberar'", async () => {
    list = () => json(body([startup({ seat: seat({ can_release: true }) })]));
    renderIt(true);
    const btn = await screen.findByRole("button", { name: "Quitar cobertura Premium a Acme" });
    expect(btn).toHaveTextContent("Quitar cobertura Premium");
    expect(document.body.textContent).not.toMatch(/Liberar|liberarlo/);
    fireEvent.click(btn);
    expect(screen.getByRole("dialog")).toHaveTextContent("Quitar cobertura Premium");
    expect(screen.getByRole("button", { name: "Quitar cobertura Premium" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Liberar/);
  });

  it("el servidor manda: 409 seat_min_period aunque el cliente creyera que podía, y muestra la fecha", async () => {
    list = () => json(body([startup({ seat: seat({ can_release: true }) })]));
    post = () => json({ error: "x", code: "seat_min_period", can_release_at: "2026-12-01T00:00:00+00:00" }, 409);
    renderIt(true);
    fireEvent.click(await screen.findByRole("button", { name: "Quitar cobertura Premium a Acme" }));
    typeReason("La startup ya no lo necesita");
    fireEvent.click(screen.getByRole("button", { name: "Quitar cobertura Premium" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Podrás quitarla desde el 1 de diciembre de 2026 (UTC).");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it.each([
    [404, "startup_not_connected", "Esa startup no está conectada a tu fondo. Recarga la lista."],
    [409, "seat_quota_reached", "Tu fondo no tiene cobertura Premium disponible. Para ampliarla, escribe a team@cloudvalley.vc."],
    [409, "seats_not_configured", "La cobertura Premium todavía no está configurada. Escribe a team@cloudvalley.vc."],
    [403, "owner_required", "Solo el dueño del fondo puede asignar o quitar cobertura Premium."],
    [503, "temporarily_unavailable", "No pudimos completar la operación ahora. Vuelve a intentarlo en un momento."],
  ])("error %i %s: mensaje en el diálogo, sin éxito falso", async (status, code, message) => {
    post = () => json({ error: "x", code }, status);
    renderIt(true);
    fireEvent.click(await screen.findByRole("button", { name: "Asignar cobertura Premium a Acme" }));
    typeReason("Acordado con el equipo de la startup");
    fireEvent.click(screen.getByRole("button", { name: "Asignar cobertura Premium" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("error de red: mensaje y el diálogo sigue abierto", async () => {
    renderIt(true);
    fireEvent.click(await screen.findByRole("button", { name: "Asignar cobertura Premium a Acme" }));
    typeReason("Acordado con el equipo de la startup");
    (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(async (_u: unknown, init?: RequestInit) => {
      if (init?.method === "POST") throw new TypeError("network");
      return list();
    });
    fireEvent.click(screen.getByRole("button", { name: "Asignar cobertura Premium" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos conectar con el servidor");
    expect(screen.getByRole("button", { name: "Asignar cobertura Premium" })).toBeEnabled();
  });
});

describe("FundSeatsSection: miembro", () => {
  it("solo lee: ve el estado y la nota, sin botones de Asignar ni Liberar", async () => {
    list = () => json(body([startup(), startup({ company_id: "c2", company_name: "Beta", seat: seat({ can_release: true }) })]));
    renderIt(false);
    expect(await screen.findByText("1 de 3 coberturas Premium usadas. Quedan 2.")).toBeInTheDocument();
    expect(screen.queryByText(/Solo el dueño del fondo/)).not.toBeInTheDocument(); // la nota única del miembro vive en Conexiones
    const rows = within(screen.getByRole("list", { name: "Cobertura Premium por startup conectada" }));
    expect(rows.queryByRole("button")).toBeNull();
    expect(posts()).toHaveLength(0);
  });

  it("si el servidor responde 403 owner_required a un POST (sesión desactualizada), lo informa", async () => {
    post = () => json({ error: "x", code: "owner_required" }, 403);
    renderIt(true);
    fireEvent.click(await screen.findByRole("button", { name: "Asignar cobertura Premium a Acme" }));
    typeReason("Acordado con el equipo de la startup");
    fireEvent.click(screen.getByRole("button", { name: "Asignar cobertura Premium" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Solo el dueño del fondo");
  });
});

describe("FundSeatsSection: plan del fondo vencido y sesión vencida", () => {
  it("con el plan vencido avisa, explica y deshabilita Asignar (el servidor ya bloquea)", async () => {
    plan = expiredPlan;
    renderIt(true);
    expect(await screen.findByTestId("seats-plan-expired")).toHaveTextContent("Mientras el plan siga vencido");
    expect(screen.getByTestId("seats-plan-expired")).not.toHaveTextContent(/venció|team@cloudvalley\.vc/); // causa, fecha y contacto: solo en el aviso de Conexiones
    expect(screen.getByTestId("seats-plan-expired")).toHaveTextContent("no da Premium y no puedes asignar cobertura Premium nueva");
    expect(screen.getByRole("button", { name: "Asignar cobertura Premium a Acme" })).toBeDisabled();
    expect(screen.getAllByText(/Mientras el plan siga vencido/)).toHaveLength(1); // solo el aviso, no cada fila
  });

  it("con el plan vigente no hay aviso", async () => {
    plan = () => json({ fund_plan: { plan: "basic", plan_valid_until: "2027-10-31", state: "active", can_manage: true } });
    renderIt(true);
    await screen.findByText("Acme");
    expect(screen.queryByTestId("seats-plan-expired")).toBeNull();
  });

  it("un 401 al cargar los seats lleva a /login conservando el destino", async () => {
    const loc = stubLocation("/conexiones");
    list = () => json({ error: "No autenticado" }, 401);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/conexiones"]}>
          <FundSeatsSection isOwner />
          <Where />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    try {
      await waitFor(() => expect(loc.assign).toHaveBeenCalledWith(`/login?next=${encodeURIComponent("/conexiones")}`));
      expect(loc.assign).toHaveBeenCalledTimes(1);
    } finally { loc.restore(); }
  });
});
