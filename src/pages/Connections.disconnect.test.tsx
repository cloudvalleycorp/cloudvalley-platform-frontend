import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Connections from "@/pages/Connections";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const redirectToLogin = vi.hoisted(() => vi.fn());
vi.mock("@/lib/navigation", async (orig) => ({ ...(await orig<typeof import("@/lib/navigation")>()), redirectToLogin }));
vi.mock("@/lib/counterpartProfile", async (orig) => ({ ...(await orig<typeof import("@/lib/counterpartProfile")>()), useCounterpartProfile: () => ({ data: undefined, isLoading: false, isError: true }) }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const conn = {
  connection_id: "k1", status: "connected", direction: "sent", counterpart_id: "x1", counterpart_name: "Fondo Norte",
  counterpart_type: "fund", message: null, requested_by_name: "Ana", created_at: "2026-09-01T00:00:00Z", responded_at: "2026-09-10T12:00:00Z",
  batch: null, year: null, counterpart_logo_url: null, counterpart_vertical: null, counterpart_website_url: null, counterpart_linkedin_url: null,
};
let sharesResponse: () => Promise<Response>;
let decideResponse: () => Promise<Response>;
let listCalls: number;
let decideCalls: number;

beforeEach(() => {
  vi.clearAllMocks();
  listCalls = 0;
  decideCalls = 0;
  sharesResponse = async () => json({ shares: [{ connection_id: "k1", report_name: "Board octubre" }, { connection_id: "k1", report_name: "Mayo" }] });
  decideResponse = async () => json({ ok: true });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    if (url.includes("list-connections")) {
      listCalls += 1;
      return json({ connections: [conn] });
    }
    if (url.includes("list-financial-report-shares")) return sharesResponse();
    if (url.includes("decide-connection")) {
      decideCalls += 1;
      return decideResponse();
    }
    if (url.includes("roadmap")) return json({ pillars: [], tasks: [], readiness_score: 0 });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

const asStartup = (owner = true) => (auth.v = { user: { id: "u" }, loading: false, role: "user", isAdmin: false, fund_id: null, company_id: "c1", is_owner: owner, email: "a@b.c" });
const asFund = (owner = true) => (auth.v = { user: { id: "u" }, loading: false, role: "investor", isAdmin: false, fund_id: "f1", company_id: null, is_owner: owner, email: "a@b.c" });
const renderIt = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <Connections />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const openStartupDialog = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Desconectar a Fondo Norte" }));
  return screen.findByRole("alertdialog");
};
const confirm = (dialog: HTMLElement, name: string) => fireEvent.click(within(dialog).getByRole("button", { name }));

describe("AUD-187: la lectura de lo compartido", () => {
  it("con la lectura fallida no se pinta 'sin reportes': un solo aviso con Reintentar y las tarjetas sin la línea", async () => {
    sharesResponse = async () => json({ error: "boom" }, 500);
    asStartup();
    renderIt();
    // La consulta reintenta una vez ante un 5xx (retryUnlessClientError), con su espera por defecto.
    expect(await screen.findByText(/No pudimos cargar los reportes compartidos/, undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Reintentar" })).toHaveLength(1);
    expect(screen.queryByText(/Ningún reporte compartido/)).toBeNull();
    expect(screen.queryByText(/Sin reportes compartidos/)).toBeNull();
    expect(screen.getByText("Fondo Norte")).toBeInTheDocument();
  });

  it("con 403 el aviso no ofrece Reintentar", async () => {
    sharesResponse = async () => json({ error: "forbidden" }, 403);
    asStartup();
    renderIt();
    expect(await screen.findByText(/No pudimos cargar los reportes compartidos/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("con 401 va a login y no pinta el aviso", async () => {
    sharesResponse = async () => json({ error: "no" }, 401);
    asStartup();
    renderIt();
    await waitFor(() => expect(redirectToLogin).toHaveBeenCalled());
    expect(screen.queryByText(/No pudimos cargar los reportes compartidos/)).toBeNull();
  });

  it("mientras carga no pinta la línea ni el vacío", async () => {
    sharesResponse = () => new Promise<Response>(() => {});
    asStartup();
    renderIt();
    await screen.findByText("Fondo Norte");
    expect(screen.queryByText(/Ningún reporte compartido/)).toBeNull();
    expect(screen.queryByText(/Reportes compartidos:/)).toBeNull();
  });

  it("vacío real dice 'Ningún reporte compartido con este fondo' y con datos lista los nombres", async () => {
    sharesResponse = async () => json({ shares: [] });
    asStartup();
    const first = renderIt();
    expect(await screen.findByText("Ningún reporte compartido con este fondo")).toBeInTheDocument();
    first.unmount();
    sharesResponse = async () => json({ shares: [{ connection_id: "k1", report_name: "Board octubre" }] });
    renderIt();
    expect(await screen.findByText("Reportes compartidos: Board octubre")).toBeInTheDocument();
  });
});

describe("AUD-176: desconectar", () => {
  it("startup: verbo único y textos por rol, con los reportes solo si la lectura cargó", async () => {
    asStartup();
    renderIt();
    await screen.findByText("Reportes compartidos: Board octubre, Mayo");
    const dialog = await openStartupDialog();
    expect(within(dialog).getByText("Desconectar a Fondo Norte")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Tus datos no se borran.");
    expect(dialog).toHaveTextContent("Fondo Norte deja de ver lo que le compartiste: reportes, documentos y métricas. Lo que ya descargó no se puede borrar.");
    expect(dialog).toHaveTextContent("Reportes que le compartes hoy: Board octubre, Mayo.");
    // El cuerpo va en children (con scroll propio), no en la descripción que lee aria-describedby.
    const describedBy = dialog.getAttribute("aria-describedby");
    expect(describedBy && document.getElementById(describedBy)).toHaveTextContent("Revisa qué cambia antes de confirmar.");
    expect(document.getElementById(describedBy as string)).not.toHaveTextContent("Tus datos no se borran");
    expect(dialog).toHaveTextContent("Si esta conexión te daba el plan Premium, termina y no vuelve sola si se reconectan.");
    expect(dialog).toHaveTextContent("Para volver a conectarse, uno de los dos puede enviar una solicitud nueva y tendrás que compartir de nuevo.");
    expect(dialog).not.toHaveTextContent("no se puede deshacer");
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Eliminar\s+conexi.n|Conexi.n\s+eliminada/);
  });

  it("startup con la lectura fallida: el diálogo se abre sin la frase de reportes", async () => {
    sharesResponse = async () => json({ error: "boom" }, 500);
    asStartup();
    renderIt();
    const dialog = await openStartupDialog();
    expect(dialog).toHaveTextContent("Lo que ya descargó no se puede borrar.");
    expect(dialog).not.toHaveTextContent("Reportes que le compartes hoy");
  });

  it("fondo: textos propios, verbo único en el menú y reconectar aparte", async () => {
    asFund();
    renderIt();
    fireEvent.keyDown(await screen.findByRole("button", { name: "Más acciones de Fondo Norte" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Desconectar" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Dejas de ver lo que Fondo Norte te compartió: reportes, documentos y métricas. Lo que ya descargaste no se borra.");
    expect(dialog).toHaveTextContent("Se libera ese lugar en tu cupo de conexiones.");
    expect(dialog).toHaveTextContent("Para volver a conectarse, uno de los dos puede enviar una solicitud nueva y Fondo Norte tendrá que compartir de nuevo.");
    expect(dialog).not.toHaveTextContent("no se puede deshacer");
  });

  it("éxito: aviso 'Te desconectaste de', cierra y recarga la lista", async () => {
    asStartup();
    renderIt();
    const dialog = await openStartupDialog();
    const before = listCalls;
    confirm(dialog, "Desconectar");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Te desconectaste de Fondo Norte"));
    await waitFor(() => expect(listCalls).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("5xx: el diálogo sigue abierto con el error y Reintentar vuelve a enviar", async () => {
    decideResponse = async () => json({ error: "boom" }, 500);
    asStartup();
    renderIt();
    const dialog = await openStartupDialog();
    confirm(dialog, "Desconectar");
    expect(await within(dialog).findByText("No pudimos desconectar a Fondo Norte. Inténtalo de nuevo.")).toBeInTheDocument();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
    decideResponse = async () => json({ ok: true });
    confirm(dialog, "Reintentar");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Te desconectaste de Fondo Norte"));
    expect(decideCalls).toBe(2);
  });

  it("400 con el mensaje exacto: cierra, avisa 'ya no estaba activa' y recarga", async () => {
    decideResponse = async () => json({ error: "Esta conexión no está activa" }, 400);
    asStartup();
    renderIt();
    const dialog = await openStartupDialog();
    const before = listCalls;
    confirm(dialog, "Desconectar");
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("Esta conexión ya no estaba activa"));
    await waitFor(() => expect(listCalls).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("409 connection_state_changed (otra pestaña o la otra parte): cierra, avisa y recarga", async () => {
    decideResponse = async () => json({ code: "connection_state_changed" }, 409);
    asStartup();
    renderIt();
    const dialog = await openStartupDialog();
    const before = listCalls;
    confirm(dialog, "Desconectar");
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("Esta conexión ya no estaba activa"));
    await waitFor(() => expect(listCalls).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("tras el éxito invalida plan, portfolio, tareas y los reportes compartidos", async () => {
    asStartup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const spy = vi.spyOn(client, "invalidateQueries");
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <Connections />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const dialog = await openStartupDialog();
    confirm(dialog, "Desconectar");
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const keys = spy.mock.calls.map((c) => JSON.stringify((c[0] as { queryKey: unknown[] }).queryKey));
    expect(keys).toEqual(
      expect.arrayContaining([
        JSON.stringify(["my-plan"]),
        JSON.stringify(["portfolio-metrics-dashboard"]),
        JSON.stringify(["portfolio-tasks"]),
        JSON.stringify(["financial-report-shares"]),
      ]),
    );
  });

  it("cualquier otro 400 va al error común y no cierra", async () => {
    decideResponse = async () => json({ error: "Dato inválido en la solicitud" }, 400);
    asStartup();
    renderIt();
    const dialog = await openStartupDialog();
    confirm(dialog, "Desconectar");
    expect(await within(dialog).findByText(/No pudimos desconectar a Fondo Norte/)).toBeInTheDocument();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("403: cierra con el mensaje de permiso y sin Reintentar", async () => {
    decideResponse = async () => json({ error: "forbidden" }, 403);
    asStartup();
    renderIt();
    const dialog = await openStartupDialog();
    confirm(dialog, "Desconectar");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Solo quien administra la cuenta puede desconectar"));
    expect(toast.error.mock.calls[0][1]).toBeUndefined();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("401: va a login", async () => {
    decideResponse = async () => json({ error: "no" }, 401);
    asStartup();
    renderIt();
    const dialog = await openStartupDialog();
    confirm(dialog, "Desconectar");
    await waitFor(() => expect(redirectToLogin).toHaveBeenCalled());
  });

  it("el miembro que no es dueño no ve el control de desconectar", async () => {
    asStartup(false);
    renderIt();
    await screen.findByText("Fondo Norte");
    expect(screen.queryByRole("button", { name: /Desconectar/ })).toBeNull();
  });
});
