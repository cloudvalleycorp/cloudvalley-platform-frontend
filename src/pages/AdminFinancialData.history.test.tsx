import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminFinancialData from "@/pages/AdminFinancialData";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), message: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let posts: { url: string; body: Record<string, unknown> }[];
let respond: (url: string) => Response;
let recordsCalls: number;

beforeEach(() => {
  vi.clearAllMocks();
  posts = [];
  recordsCalls = 0;
  respond = () => json({ deleted: true, previous_value: 1200, audit_id: "a1", notes: [] });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (init?.method === "POST") {
      posts.push({ url, body: JSON.parse(String(init.body)) });
      return respond(url);
    }
    if (url.includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme", is_active: true }] });
    if (url.includes("list-report-status")) return json({ statuses: [] });
    if (url.includes("manage-plans")) return json({ companies: [], next_cursor: null });
    if (url.includes("list-sources")) return json({ sources: [] });
    if (url.includes("list-records")) {
      recordsCalls += 1;
      return json({ records: [{ period: "2026-11", revenue: 1200 }], record_ids: { "2026-11": { revenue: "c1_2026-11_revenue_manual_form" } } });
    }
    if (url.includes("list-metrics")) return json({ metrics: [{ metric_type: "input", input_key: "revenue", name: "Revenue" }] });
    return json({ logs: [] });
  });
});
afterEach(() => vi.restoreAllMocks());

async function openEditor() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <AdminFinancialData />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Historial" }));
  fireEvent.click(await screen.findByRole("button", { name: "Editar Revenue de 2026-11" }));
  return screen.findByRole("dialog", { name: "Editar Revenue (noviembre 2026)" });
}
const click = (dialog: HTMLElement, name: string) => fireEvent.click(within(dialog).getByRole("button", { name }));

describe("Historial de datos financieros: corregir y eliminar un valor", () => {
  it("cada celda tiene una sola acción: la papelera ya no está en la tabla", async () => {
    await openEditor();
    expect(screen.queryByRole("button", { name: /Eliminar Revenue de/, hidden: true })).not.toBeInTheDocument();
  });

  it("Guardar manda el record_id de list-records a update-record", async () => {
    respond = () => json({ record_id: "x", changed: true, previous_value: 1200, value: 1300, audit_id: "a", updated_at: "" });
    const dialog = await openEditor();
    fireEvent.change(within(dialog).getByLabelText("Valor"), { target: { value: "1300" } });
    click(dialog, "Guardar");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Valor actualizado"));
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toMatch(/\/update-record$/);
    expect(posts[0].body).toEqual({ company_id: "c1", record_id: "c1_2026-11_revenue_manual_form", value: 1300 });
  });

  it("un campo vacío no se guarda como cero", async () => {
    const dialog = await openEditor();
    fireEvent.change(within(dialog).getByLabelText("Valor"), { target: { value: "" } });
    click(dialog, "Guardar");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Escribe el nuevo valor como número.");
    expect(posts).toHaveLength(0);
  });

  it("un 0 escrito por la persona sí es un valor válido y se guarda", async () => {
    respond = () => json({ record_id: "x", changed: true, previous_value: 1200, value: 0, audit_id: "a", updated_at: "" });
    const dialog = await openEditor();
    fireEvent.change(within(dialog).getByLabelText("Valor"), { target: { value: "0" } });
    click(dialog, "Guardar");
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0].body).toEqual({ company_id: "c1", record_id: "c1_2026-11_revenue_manual_form", value: 0 });
  });

  it("eliminar se confirma dentro del mismo diálogo, con foco en Volver, y manda el record_id a delete-record", async () => {
    respond = () => json({ deleted: true, previous_value: 1200, audit_id: "a1", notes: [{ code: "n", message: "El período quedó sin valores." }] });
    const dialog = await openEditor();
    click(dialog, "Eliminar valor");
    expect(posts).toHaveLength(0);
    expect(dialog).toHaveAccessibleName("¿Eliminar Revenue de noviembre 2026?");
    expect(dialog).toHaveTextContent("Esta acción no se puede deshacer. La startup y los fondos que ven datos en vivo dejan de ver este valor.");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Volver" })).toHaveFocus();
    const before = recordsCalls;
    click(dialog, "Eliminar valor");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Valor eliminado"));
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toMatch(/\/delete-record$/);
    expect(posts[0].body).toEqual({ company_id: "c1", record_id: "c1_2026-11_revenue_manual_form" });
    expect(toast.message).toHaveBeenCalledWith("El período quedó sin valores.");
    await waitFor(() => expect(recordsCalls).toBeGreaterThan(before));
  });

  it("Escape y la X en la confirmación vuelven a la edición sin cerrar", async () => {
    const dialog = await openEditor();
    click(dialog, "Eliminar valor");
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(dialog).toHaveAccessibleName("Editar Revenue (noviembre 2026)");
    click(dialog, "Eliminar valor");
    click(dialog, "Cerrar");
    expect(dialog).toHaveAccessibleName("Editar Revenue (noviembre 2026)");
    expect(within(dialog).getByLabelText("Valor")).toHaveValue(1200);
  });

  it.each([400, 403, 409, 503])("un %s al eliminar no dice que se eliminó y deja el diálogo con la causa", async (status) => {
    respond = () => json({ error: "x", message: "No pudimos borrar el valor." }, status);
    const dialog = await openEditor();
    click(dialog, "Eliminar valor");
    click(dialog, "Eliminar valor");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("No pudimos borrar el valor.");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("un estado de carga desconocido no rompe la tabla y se muestra como 'Sin dato'", async () => {
    const base = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
      if (String(u).includes("list-report-status")) return json({ statuses: [{ company_id: "c1", company_name: "Acme", period: "2026-11", status: "algo_nuevo" }] });
      return base(u, init);
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <AdminFinancialData />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect((await screen.findAllByText("Sin dato")).length).toBeGreaterThan(0);
  });

  it("tras un 500 al eliminar, el foco vuelve a un botón (Volver) y no queda en el contenedor", async () => {
    respond = () => json({ error: "x", message: "No pudimos borrar el valor." }, 500);
    const dialog = await openEditor();
    click(dialog, "Eliminar valor");
    click(dialog, "Eliminar valor");
    await within(dialog).findByRole("alert");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Volver" })).toHaveFocus());
  });

  it("tras un 500 al guardar, el foco vuelve a Guardar", async () => {
    respond = () => json({ error: "x", message: "No pudimos guardar el valor." }, 500);
    const dialog = await openEditor();
    click(dialog, "Guardar");
    await within(dialog).findByRole("alert");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Guardar" })).toHaveFocus());
  });

  it("un 404 dice 'No encontramos ese valor', cierra y vuelve a leer", async () => {
    respond = () => json({ error: "record_not_found", message: "No encontramos ese valor." }, 404);
    const dialog = await openEditor();
    const before = recordsCalls;
    click(dialog, "Eliminar valor");
    click(dialog, "Eliminar valor");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No encontramos ese valor"));
    expect(toast.success).not.toHaveBeenCalled();
    await waitFor(() => expect(recordsCalls).toBeGreaterThan(before));
  });
});
