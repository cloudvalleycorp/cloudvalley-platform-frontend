import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminFinancialData from "@/pages/AdminFinancialData";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

type Entry = { company_id: string; company_name: string; sources: string[]; manual_form_enabled: boolean; sheet_enabled: boolean };
const acme: Entry = { company_id: "c1", company_name: "Acme", sources: ["manual_form"], manual_form_enabled: true, sheet_enabled: false };

let listSources: () => Response;
let assign: (body: unknown) => Response;
let assignBodies: unknown[];
let managePlans: (url: string) => Response;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.clearAllMocks();
  assignBodies = [];
  managePlans = () =>
    json({
      companies: [
        {
          company_id: "c1", name: "Acme", is_active: true, missing_plan: false,
          effective: { tier: "premium", state: "active", payer_type: "granted", payer_fund_id: null, valid_until: "2027-01-31" },
          sources: [{ source_id: "s1", plan: "premium", payer_type: "granted", payer_fund_id: null, valid_until: "2027-01-31", review_at: "2026-12-15", status: "active", reason: "Piloto acordado", created_by: "a", created_at: null }],
        },
      ],
      next_cursor: null,
    });
  listSources = () => json({ sources: [acme] });
  assign = () => json({ company_id: "c1", sources: [], changed: [] });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (url.includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme", is_active: true }] });
    if (url.includes("list-report-status")) return json({ statuses: [] });
    if (url.includes("manage-plans")) return managePlans(url);
    if (url.includes("list-funds")) return json({ funds: [] });
    if (url.includes("list-sources")) return listSources();
    if (url.includes("assign-source")) {
      const body = JSON.parse(String(init?.body));
      assignBodies.push(body);
      return assign(body);
    }
    return json({});
  });
});
afterEach(() => vi.restoreAllMocks());

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AdminFinancialData />
      </MemoryRouter>
    </QueryClientProvider>
  );
}
const manualSwitch = () => screen.findByRole("switch", { name: /Carga manual \(incluida\)/ });

describe("AdminFinancialData: plan y datos", () => {
  it("el interruptor de planillas premium ya no existe: el plan se gestiona desde manage-plans", async () => {
    renderPage();
    await manualSwitch();
    expect(screen.queryByRole("switch", { name: /Planillas con IA/ })).not.toBeInTheDocument();
  });

  it("muestra el plan efectivo de cada startup, con vigencia y cantidad de planes", async () => {
    renderPage();
    expect(await screen.findByText("Premium, vigente")).toBeInTheDocument();
    expect(screen.getByText(/Hasta el 31 de enero de 2027 · 1 plan asignado/)).toBeInTheDocument();
  });

  it("si manage-plans falla avisa con Reintentar y no inventa un plan", async () => {
    managePlans = () => json({}, 403);
    renderPage();
    const alerts = await screen.findAllByRole("alert");
    expect(alerts.some((a) => a.textContent?.includes("No pudimos cargar el plan efectivo de cada startup"))).toBe(true);
    expect(screen.queryByText("Premium, vigente")).not.toBeInTheDocument();
    expect(screen.queryByText("Sin datos del plan")).not.toBeInTheDocument();
    expect(screen.getAllByText("Sin dato").length).toBeGreaterThan(0);
  });

  it("ADM-24: 'Gestionar plan' es un enlace a la ficha de la startup, sin diálogo aquí", async () => {
    renderPage();
    expect(await screen.findByRole("link", { name: "Gestionar el plan de Acme" })).toHaveAttribute("href", "/admin/startup/c1?bloque=plan");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  const pause = async (reason = "Pedido de la startup") => {
    fireEvent.click(await manualSwitch());
    const dialog = await screen.findByRole("dialog");
    if (reason) fireEvent.change(within(dialog).getByLabelText(/Motivo/), { target: { value: reason } });
    return dialog;
  };

  it("pausar abre un diálogo, exige motivo y manda reason junto con set.manual_form", async () => {
    assign = () => json({ company_id: "c1", sources: [], changed: [{ source: "manual_form", previous_is_active: true, is_active: false }] });
    renderPage();
    const sw = await manualSwitch();
    fireEvent.click(sw);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/no podrá cargar datos a mano hasta que lo reactives/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Nota interna: la startup no la ve/)).toBeInTheDocument();
    expect(sw).toBeChecked();
    fireEvent.click(within(dialog).getByRole("button", { name: "Pausar carga manual" }));
    expect(assignBodies).toEqual([]);
    expect(await within(dialog).findByText(/al menos 3 caracteres/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/Motivo/), { target: { value: "  Pedido de la startup  " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Pausar carga manual" }));
    await waitFor(() => expect(assignBodies).toEqual([{ company_id: "c1", set: { manual_form: false }, reason: "Pedido de la startup" }]));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(toast.success.mock.calls[0][0]).toMatch(/Plan actualizado/);
  });

  it("cancelar el diálogo no manda nada y deja el interruptor como estaba", async () => {
    renderPage();
    const sw = await manualSwitch();
    fireEvent.click(sw);
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(assignBodies).toEqual([]);
    expect(sw).toBeChecked();
  });

  it("reanudar pide confirmación con motivo opcional y manda set true", async () => {
    listSources = () => json({ sources: [{ ...acme, manual_form_enabled: false }] });
    renderPage();
    fireEvent.click(await manualSwitch());
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Reactivar carga manual" }));
    await waitFor(() => expect(assignBodies).toEqual([{ company_id: "c1", set: { manual_form: true } }]));
  });

  it("un 400 de motivo muestra el texto del servidor en el campo y el interruptor no se mueve", async () => {
    assign = () => json({ error: "El motivo es demasiado corto.", code: "reason_invalid" }, 400);
    renderPage();
    const sw = await manualSwitch();
    const dialog = await pause("abc");
    fireEvent.click(within(dialog).getByRole("button", { name: "Pausar carga manual" }));
    expect(await within(dialog).findByText(/El motivo es demasiado corto\./)).toBeInTheDocument();
    expect(sw).toBeChecked();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("otro 400 con error en español se muestra en el aviso, no el código", async () => {
    assign = () => json({ error: "No se puede cambiar esta fuente.", code: "other" }, 400);
    renderPage();
    const sw = await manualSwitch();
    const dialog = await pause();
    fireEvent.click(within(dialog).getByRole("button", { name: "Pausar carga manual" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toContain("No se puede cambiar esta fuente.");
    expect(sw).toBeChecked();
  });

  it("un error del servidor deja el interruptor como estaba y lo explica, sin éxito", async () => {
    assign = () => json({ error: "boom" }, 500);
    renderPage();
    const sw = await manualSwitch();
    const dialog = await pause();
    fireEvent.click(within(dialog).getByRole("button", { name: "Pausar carga manual" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(sw).toBeChecked();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("un fallo de red deja el interruptor como estaba", async () => {
    assign = () => {
      throw new Error("red");
    };
    renderPage();
    const sw = await manualSwitch();
    const dialog = await pause();
    fireEvent.click(within(dialog).getByRole("button", { name: "Pausar carga manual" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(sw).toBeChecked();
  });

  it("si changed viene vacío no dice Plan actualizado", async () => {
    assign = () => json({ company_id: "c1", sources: ["manual_form"], changed: [] });
    renderPage();
    const dialog = await pause();
    fireEvent.click(within(dialog).getByRole("button", { name: "Pausar carga manual" }));
    await waitFor(() => expect(assignBodies).toHaveLength(1));
    await waitFor(() => expect(toast.info).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("con un error en el motivo, la ayuda y el contador van aparte del error y siguen visibles", async () => {
    renderPage();
    fireEvent.click(await manualSwitch());
    const dialog = await screen.findByRole("dialog");
    const field = within(dialog).getByLabelText(/Motivo/);
    fireEvent.change(field, { target: { value: "ab" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Pausar carga manual" }));
    const err = await within(dialog).findByText(/al menos 3 caracteres/);
    expect(err.textContent).not.toMatch(/Nota interna/);
    expect(err.textContent).not.toMatch(/\d+\/\d+/);
    const help = within(dialog).getByText(/Nota interna: la startup no la ve/);
    expect(help).toBeVisible();
    expect(help.textContent).toMatch(/2\/\d+/);
    expect(err.contains(help)).toBe(false);
    expect(help).toHaveClass("text-text-secondary");
    const described = (field.getAttribute("aria-describedby") ?? "").split(" ");
    expect(described).toContain(err.id);
    expect(described).toContain(help.id);
  });

  it("una startup pausada se ve apagada y muestra la fecha y el motivo como texto, sin HTML", async () => {
    listSources = () =>
      json({ sources: [{ ...acme, manual_form_enabled: false, paused_reason: "<b>x</b> pedido", paused_by: "sess-1", paused_at: "2026-12-10T15:00:00+00:00" }] });
    renderPage();
    expect(await manualSwitch()).not.toBeChecked();
    const note = await screen.findByText(/Pausada el 10 de diciembre de 2026/);
    expect(note.textContent).toBe("Pausada el 10 de diciembre de 2026: <b>x</b> pedido");
    expect(note.querySelector("b")).toBeNull();
    expect(screen.queryByText(/sess-1/)).not.toBeInTheDocument();
  });

  it("una pausa anterior al motivo (sin fecha ni motivo) muestra Pausada; con fecha, Pausada el {fecha}", async () => {
    listSources = () => json({ sources: [{ ...acme, manual_form_enabled: false, paused_reason: null, paused_by: null, paused_at: null }] });
    const first = renderPage();
    expect(await manualSwitch()).not.toBeChecked();
    expect(screen.getAllByText("Pausada")).toHaveLength(1);
    first.unmount();
    listSources = () => json({ sources: [{ ...acme, manual_form_enabled: false, paused_reason: null, paused_at: "2026-12-10T15:00:00+00:00" }] });
    renderPage();
    expect(await screen.findAllByText("Pausada el 10 de diciembre de 2026")).toHaveLength(1);
  });

  it("con la carga manual activa no muestra ninguna nota de pausa", async () => {
    listSources = () => json({ sources: [{ ...acme, manual_form_enabled: true, paused_reason: "viejo", paused_at: "2026-12-10T15:00:00+00:00" }] });
    renderPage();
    expect(await manualSwitch()).toBeChecked();
    expect(screen.queryByText(/Pausada/)).not.toBeInTheDocument();
  });

  it("hay exactamente una nota por startup pausada; por debajo de sm es solo la fecha y desde sm lleva el motivo con tope de 3 líneas", async () => {
    const reason = "x".repeat(500);
    listSources = () => json({ sources: [{ ...acme, manual_form_enabled: false, paused_reason: reason, paused_at: "2026-12-10T15:00:00+00:00" }] });
    renderPage();
    await manualSwitch();
    const notes = screen.getAllByText(/Pausada el 10 de diciembre de 2026/);
    expect(notes).toHaveLength(1);
    const note = notes[0];
    expect(note).toHaveAttribute("title", `Pausada el 10 de diciembre de 2026: ${reason}`);
    for (const cls of ["w-full", "min-w-0", "break-words", "line-clamp-3"]) expect(note).toHaveClass(cls);
    expect(note).not.toHaveClass("sm:block");
    expect(note).not.toHaveClass("block");
    expect(note).not.toHaveClass("hidden");
    const span = note.querySelector("span")!;
    expect(span).toHaveClass("max-sm:hidden");
    expect(span.textContent).toBe(`: ${reason}`);
    expect(note.textContent).toBe(`Pausada el 10 de diciembre de 2026: ${reason}`);
    expect(note.closest("td")).toBe(screen.getByRole("switch").closest("td"));
  });

  it("la sangría de la nota de pausa existe solo desde sm", async () => {
    listSources = () => json({ sources: [{ ...acme, manual_form_enabled: false, paused_reason: "motivo", paused_at: null }] });
    renderPage();
    await manualSwitch();
    const note = screen.getByText(/Pausada/);
    expect(note.className).toMatch(/pausedNote/);
    const css = readFileSync(resolve(__dirname, "AdminFinancialData.module.css"), "utf8");
    const rule = css.match(/\.pausedNote\s*\{[^}]*\}/g) ?? [];
    expect(rule).toHaveLength(1);
    const media = css.match(/@media \(min-width: 640px\)\s*\{\s*\.pausedNote\s*\{[^}]*padding-inline-start[^}]*\}\s*\}/);
    expect(media).not.toBeNull();
    // Fuera del @media no hay ninguna regla .pausedNote.
    expect(css.replace(media![0], "")).not.toMatch(/\.pausedNote/);
  });

  it("el diálogo de reactivar muestra el motivo completo y la fecha como texto", async () => {
    const reason = "y".repeat(500);
    listSources = () => json({ sources: [{ ...acme, manual_form_enabled: false, paused_reason: reason, paused_at: "2026-12-10T15:00:00+00:00" }] });
    renderPage();
    fireEvent.click(await manualSwitch());
    const dialog = await screen.findByRole("dialog");
    const block = within(dialog).getByText(`Pausada el 10 de diciembre de 2026. Motivo: ${reason}`);
    expect(block).toHaveClass("break-words");
    expect(block).toHaveClass("text-text-secondary");
    expect(block.className).not.toMatch(/line-clamp|truncate/);
  });

  it("el diálogo de reactivar no interpreta HTML del motivo y, sin motivo, solo dice la fecha", async () => {
    listSources = () => json({ sources: [{ ...acme, manual_form_enabled: false, paused_reason: "<b>x</b> pedido", paused_at: "2026-12-10T15:00:00+00:00" }] });
    const first = renderPage();
    fireEvent.click(await manualSwitch());
    let dialog = await screen.findByRole("dialog");
    const block = within(dialog).getByText("Pausada el 10 de diciembre de 2026. Motivo: <b>x</b> pedido");
    expect(block.querySelector("b")).toBeNull();
    first.unmount();
    listSources = () => json({ sources: [{ ...acme, manual_form_enabled: false, paused_reason: null, paused_at: "2026-12-10T15:00:00+00:00" }] });
    renderPage();
    fireEvent.click(await manualSwitch());
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Pausada el 10 de diciembre de 2026.")).toBeInTheDocument();
    expect(within(dialog).queryByText(/Motivo:/)).not.toBeInTheDocument();
  });

  it("al pausar, el diálogo no muestra el bloque de la pausa anterior", async () => {
    renderPage();
    fireEvent.click(await manualSwitch());
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByText(/Pausada el/)).not.toBeInTheDocument();
  });

  it("aria-describedby del motivo incluye siempre la ayuda, sin error y con error", async () => {
    renderPage();
    fireEvent.click(await manualSwitch());
    const dialog = await screen.findByRole("dialog");
    const field = within(dialog).getByLabelText(/Motivo/);
    const texts = () => (field.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? "");
    expect(texts().some((t) => /Nota interna: la startup no la ve/.test(t) && /0\/\d+/.test(t))).toBe(true);
    fireEvent.change(field, { target: { value: "ab" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Pausar carga manual" }));
    await within(dialog).findByText(/al menos 3 caracteres/);
    const t = texts();
    expect(t.some((x) => /al menos 3 caracteres/.test(x))).toBe(true);
    expect(t.some((x) => /Nota interna: la startup no la ve/.test(x) && /2\/\d+/.test(x))).toBe(true);
  });

  it("si list-sources falla muestra el error con Reintentar y no interruptores falsos", async () => {
    listSources = () => json({}, 500);
    renderPage();
    const alerts = await screen.findAllByRole("alert");
    const alert = alerts.find((a) => a.textContent?.includes("el plan de cada startup"))!;
    expect(within(alert).getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    listSources = () => json({ sources: [acme] });
    fireEvent.click(within(alert).getByRole("button", { name: "Reintentar" }));
    expect(await manualSwitch()).toBeChecked();
  });
});
