import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminPlansPage from "@/pages/AdminPlansPage";

// D205 (ADM-09): cuatro pestañas en /admin/plans, con el valor derivado de ?bloque=.
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let fetchCalls: string[];
const scroll = vi.fn();

function Probe() {
  const loc = useLocation();
  const type = useNavigationType();
  return <output data-testid="probe" data-search={loc.search} data-type={type} />;
}
const renderPage = (bloque?: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[bloque ? `/admin/plans?bloque=${bloque}` : "/admin/plans"]}>
        <Probe />
        <Routes>
          <Route path="/admin/plans" element={<AdminPlansPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
const search = () => screen.getByTestId("probe").getAttribute("data-search");
const tab = (name: string) => screen.getByRole("tab", { name });
const TAB_NAMES = ["Altas y registro", "Planes y cobertura Premium", "IA", "Correos y legal"];
const mouseTab = (name: string) => fireEvent.mouseDown(tab(name), { button: 0, ctrlKey: false });

beforeEach(() => {
  vi.clearAllMocks();
  fetchCalls = [];
  Element.prototype.scrollIntoView = scroll;
  auth.v = { user: { id: "a" }, loading: false, isAdmin: true, role: "admin" };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    fetchCalls.push(url);
    const entity = new URL(url, "http://x").searchParams.get("entity") ?? "";
    if (entity === "funds") return json({ funds: [], next_cursor: null });
    if (entity === "signup")
      return json({
        signup: { startup: { open: false, daily_cap: 50, configured: false, registered_today: 0 }, fund: { open: false, daily_cap: 5, configured: false, registered_today: 0 } },
        turnstile: { site_key: "0x4AAA", verified: false, verified_at: null }, plan_link_redemptions_today: 0, new_funds: [], new_companies: [], people_without_organization: [], links_summary: {},
      });
    if (entity === "signup_links") return json({ links: [], next_cursor: null });
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

describe("AdminPlansPage: pestañas (D205)", () => {
  it("por defecto muestra las 4 pestañas con la primera activa y las tres colas arriba", async () => {
    renderPage();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(TAB_NAMES);
    expect(tab("Altas y registro")).toHaveAttribute("aria-selected", "true");
    const startups = screen.getByTestId("bloque-startups");
    expect(within(startups).getByRole("heading", { level: 2, name: "Pendientes de alta" })).toBeVisible();
    for (const t of ["Startups nuevas", "Personas sin organización", "Fondos nuevos sin plan"]) expect(await within(startups).findByText(new RegExp(t))).toBeVisible();
    const order = ["startups", "registro", "enlaces", "invitaciones"].map((id) => screen.getByTestId(`bloque-${id}`));
    for (let i = 1; i < order.length; i++) expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ajustes de la plataforma");
    expect(screen.getByText("Altas y registro, planes y cobertura Premium, IA, correos y textos legales. Cada cambio pide un motivo y queda registrado.")).toBeInTheDocument();
  });

  it.each([
    ["registro", "Altas y registro"], ["startups", "Altas y registro"], ["enlaces", "Altas y registro"], ["invitaciones", "Altas y registro"],
    ["fondos", "Planes y cobertura Premium"], ["seats", "Planes y cobertura Premium"],
    ["ajustes", "IA"], ["legales", "Correos y legal"], ["no-enviar", "Correos y legal"],
  ])("?bloque=%s abre la pestaña %s, hace scroll y enfoca el bloque", (id, tabName) => {
    renderPage(id);
    expect(tab(tabName)).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId(`bloque-${id}`)).toBeVisible();
    expect(scroll).toHaveBeenCalled();
    expect(document.activeElement?.id).toBe(`bloque-${id}`);
  });

  it("?bloque= inválido abre la primera pestaña sin error y sin reescribir la URL", () => {
    renderPage("zzz");
    expect(tab("Altas y registro")).toHaveAttribute("aria-selected", "true");
    expect(search()).toBe("?bloque=zzz");
    expect(screen.getByTestId("probe")).toHaveAttribute("data-type", "POP");
    expect(scroll).not.toHaveBeenCalled();
  });

  it("cambiar de pestaña con flechas escribe la URL con replace, deja el foco en el rótulo y no hace scroll", async () => {
    renderPage();
    tab("Altas y registro").focus();
    fireEvent.keyDown(tab("Altas y registro"), { key: "ArrowRight" });
    await waitFor(() => expect(tab("Planes y cobertura Premium")).toHaveAttribute("aria-selected", "true"), { timeout: 4000 });
    expect(search()).toBe("?bloque=fondos");
    expect(screen.getByTestId("probe")).toHaveAttribute("data-type", "REPLACE");
    expect(document.activeElement).toBe(tab("Planes y cobertura Premium"));
    expect(scroll).not.toHaveBeenCalledWith({ block: "start" });
    expect(screen.getByTestId("bloque-fondos")).toBeVisible();
  });

  it("cambiar de pestaña con el ratón escribe el primer bloque, sin scroll ni foco en el bloque; una URL externa sí enfoca", () => {
    renderPage();
    mouseTab("Correos y legal");
    expect(search()).toBe("?bloque=legales");
    expect(scroll).not.toHaveBeenCalled();
    expect(document.activeElement?.id).not.toBe("bloque-legales");
    mouseTab("IA");
    expect(search()).toBe("?bloque=ajustes");
    expect(scroll).not.toHaveBeenCalled();
  });

  it("lo escrito a medio llenar (el diálogo y su campo viven en la tarjeta) sobrevive al cambiar de pestaña y volver", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Cambiar la clave del sitio de Turnstile" }));
    fireEvent.change(screen.getByLabelText("Clave del sitio"), { target: { value: "0xESCRITO" } });
    // El diálogo es modal (el resto queda aria-hidden): se llega a las pestañas con hidden: true, como lo haría una URL externa.
    fireEvent.mouseDown(screen.getByRole("tab", { name: "IA", hidden: true }), { button: 0, ctrlKey: false });
    expect(search()).toBe("?bloque=ajustes");
    expect(screen.getByTestId("bloque-startups").closest("[role=tabpanel]")).toHaveAttribute("hidden");
    expect(screen.getByLabelText("Clave del sitio")).toHaveValue("0xESCRITO");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Altas y registro", hidden: true }), { button: 0, ctrlKey: false });
    expect(screen.getByLabelText("Clave del sitio")).toHaveValue("0xESCRITO");
  });

  it("'No enviar invitaciones' vive en Correos y legal, 'Textos legales' ya no lo incluye y su enlace copia ?bloque=no-enviar", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderPage("legales");
    const legales = screen.getByTestId("bloque-legales");
    expect(within(legales).queryByText("No enviar invitaciones")).toBeNull();
    const noEnviar = screen.getByTestId("bloque-no-enviar");
    expect(noEnviar).toBeVisible();
    expect(noEnviar.closest("[role=tabpanel]")).toBe(legales.closest("[role=tabpanel]"));
    expect(within(noEnviar).getAllByText("No enviar invitaciones").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Copiar enlace a este bloque: No enviar invitaciones" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}${window.location.pathname}?bloque=no-enviar`));
  });

  it("al enfocar un rótulo lo trae a la vista en horizontal sin mover la página en vertical (360 px)", () => {
    renderPage();
    scroll.mockClear();
    fireEvent.focus(tab("Planes y cobertura Premium"));
    expect(scroll).toHaveBeenCalledWith({ inline: "nearest", block: "nearest" });
  });

  it("un rol que no es admin ve WrongRoleScreen, sin pestañas y sin pedir nada", () => {
    auth.v = { user: { id: "u" }, loading: false, isAdmin: false, role: "user" };
    renderPage("ajustes");
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByText("Ajustes de la plataforma")).toBeNull();
    expect(fetchCalls).toHaveLength(0);
  });
});
