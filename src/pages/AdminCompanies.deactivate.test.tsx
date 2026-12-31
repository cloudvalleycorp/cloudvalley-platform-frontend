import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import AdminCompanies from "@/pages/AdminCompanies";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, email: "admin@example.test" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let patches: Record<string, unknown>[];
let companies: unknown[];
let patchMode: "ok" | "server-error" | "network";

beforeEach(() => {
  patches = [];
  patchMode = "ok";
  companies = [{ company_id: "c1", name: "Acme Test", is_active: true, is_demo: false }];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    if (init?.method === "PATCH") {
      patches.push(JSON.parse(String(init.body)));
      if (patchMode === "network") throw new TypeError("network");
      if (patchMode === "server-error") return json({ error: "boom" }, 500);
      return json({ message: "ok", results: (JSON.parse(String(init.body)).company_ids ?? []).map((id: string) => ({ id, success: true })) });
    }
    if (String(u).includes("list-companies")) return json({ companies });
    return json({ users: [] });
  });
});
afterEach(() => vi.restoreAllMocks());

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><AdminCompanies /></MemoryRouter>
    </QueryClientProvider>,
  );

describe("AUD-059: apagar 'Activa' y guardar pide confirmación con las consecuencias", () => {
  it("Guardar sin apagar el interruptor no pregunta nada", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    // Sin apagar el interruptor, Guardar no pide confirmación.
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0].is_active).toBe(true);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("al apagar 'Activa' y guardar, abre la confirmación; solo al confirmar envía is_active false", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    fireEvent.click(within(form).getByRole("switch", { name: "Startup activa" }));
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("¿Desactivar Acme Test?");
    expect(confirm).toHaveTextContent("se borra definitivamente en 30 días");
    expect(confirm).toHaveTextContent("Sus miembros se desvinculan");
    expect(confirm).toHaveTextContent("Las conexiones no se restablecen");
    expect(patches).toHaveLength(0);
    fireEvent.click(within(confirm).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(patches).toHaveLength(0);
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toMatchObject({ company_id: "c1", is_active: false });
  });
});

describe("Desactivar una startup: consecuencias, aviso y errores dentro del formulario", () => {
  const openDeactivation = async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    fireEvent.click(within(form).getByRole("switch", { name: "Startup activa" }));
    return form;
  };

  it("Eliminar y Desactivar muestran la misma lista y dicen lo que se libera y que lo compartido deja de verse", async () => {
    const form = await openDeactivation();
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    const deactivate = await screen.findByRole("alertdialog");
    const deactivateItems = within(deactivate).getAllByRole("listitem").map((li) => li.textContent);
    expect(deactivate).toHaveTextContent("lo compartido con ellos deja de verse y se libera el cupo de cada fondo");
    fireEvent.click(within(deactivate).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    fireEvent.click(within(form).getByRole("button", { name: "Eliminar" }));
    const remove = await screen.findByRole("alertdialog");
    expect(within(remove).getAllByRole("listitem").map((li) => li.textContent)).toEqual(deactivateItems);
    // La contradicción anterior ya no existe: nunca se dice que el vínculo no se restablece.
    expect(remove).not.toHaveTextContent("no se restablece al reactivarla");
    expect(remove).toHaveTextContent("Al reactivarla vuelven los miembros que sigan sin organización");
  });

  it("si el formulario tenía otros cambios, el diálogo dice que no se guardan", async () => {
    const form = await openDeactivation();
    fireEvent.change(within(form).getByLabelText("Nombre"), { target: { value: "Otro nombre" } });
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Los demás cambios de este formulario no se guardan.");
  });

  it("sin otros cambios no se agrega esa frase", async () => {
    const form = await openDeactivation();
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alertdialog")).not.toHaveTextContent("Los demás cambios");
  });

  it("el aviso de éxito dice cuándo se borra y cómo reactivarla", async () => {
    const form = await openDeactivation();
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Startup desactivada. Se borra definitivamente en 30 días; hasta entonces la puedes reactivar desde Editar."),
    );
  });

  it("un fallo del servidor deja el error dentro del formulario y no lo cierra", async () => {
    patchMode = "server-error";
    const form = await openDeactivation();
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(await within(form).findByRole("alert")).toHaveTextContent("No se pudo guardar los cambios de la startup porque el servidor falló");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("un fallo de red también queda visible dentro del formulario", async () => {
    patchMode = "network";
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("no hubo conexión con el servidor");
  });

  it("en bloque no cuenta ni envía las startups que ya están inactivas", async () => {
    companies = [
      { company_id: "c1", name: "Acme Test", is_active: true, is_demo: false },
      { company_id: "c2", name: "Vieja Test", is_active: false, is_demo: false },
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    const bar = screen.getByRole("region", { name: "Acciones sobre la selección" });
    fireEvent.click(within(bar).getByRole("button", { name: "Desactivar" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("¿Desactivar 1 startup?");
    expect(confirm).toHaveTextContent("Las que ya están inactivas no cambian.");
    fireEvent.click(within(confirm).getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(patches).toEqual([{ company_ids: ["c1"], is_active: false }]));
  });
});
