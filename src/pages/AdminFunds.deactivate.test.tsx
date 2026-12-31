import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";
import AdminFunds from "@/pages/AdminFunds";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, email: "admin@example.test" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let patches: Record<string, unknown>[];
let patchMode: "ok" | "server-error" | "network";
let postMode: "ok" | "server-error" | "network";
let fundActive = true;
let listCalls: number;

beforeEach(() => {
  patches = [];
  patchMode = "ok";
  postMode = "ok";
  fundActive = true;
  listCalls = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (init?.method === "PATCH") {
      patches.push(JSON.parse(String(init.body)));
      if (patchMode === "network") throw new TypeError("network");
      if (patchMode === "server-error") return json({ error: "boom" }, 500);
      return json({ message: "ok" });
    }
    if (init?.method === "POST") {
      if (postMode === "network") throw new TypeError("network");
      if (postMode === "server-error") return json({ error: "boom" }, 503);
      return json({ message: "ok" });
    }
    if (url.includes("list-funds")) listCalls += 1;
    if (url.includes("list-funds")) return json({ funds: [{ fund_id: "f1", name: "Fondo Test", is_active: fundActive, is_demo: false, portfolio: [], members: [] }] });
    if (url.includes("list-companies")) return json({ companies: [] });
    return json({ users: [], plans: [] });
  });
});
afterEach(() => vi.restoreAllMocks());

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><AdminFunds /></MemoryRouter>
    </QueryClientProvider>,
  );

const openDeactivation = async () => {
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
  const form = await screen.findByRole("dialog");
  fireEvent.click(within(form).getByRole("switch", { name: "Fondo activo" }));
  return form;
};

describe("Fondos: apagar 'Activo' y guardar pide confirmación con las consecuencias", () => {
  it("no envía nada hasta confirmar; Cancelar no desactiva", async () => {
    const form = await openDeactivation();
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("¿Desactivar Fondo Test?");
    expect(confirm).toHaveTextContent("se borra definitivamente en 30 días");
    expect(confirm).toHaveTextContent("Se desconecta de todas sus startups, que dejan de compartirle información");
    expect(confirm).toHaveTextContent("Las conexiones no se restablecen");
    expect(patches).toHaveLength(0);
    fireEvent.click(within(confirm).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(patches).toHaveLength(0);
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toEqual({ fund_id: "f1", is_active: false });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Fondo desactivado. Se borra definitivamente en 30 días; hasta entonces lo puedes reactivar desde Editar."),
    );
  });

  it("Guardar sin apagar el interruptor no pregunta nada", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("Eliminar usa la misma lista de consecuencias y no dice que el vínculo no se restablece", async () => {
    const form = await openDeactivation();
    fireEvent.click(within(form).getByRole("button", { name: "Eliminar" }));
    const remove = await screen.findByRole("alertdialog");
    expect(remove).toHaveTextContent("Al reactivarlo vuelven los miembros que sigan sin organización");
    expect(remove).not.toHaveTextContent("no se restablece al reactivarlo");
  });

  it("con otros cambios en el formulario, el diálogo avisa que no se guardan", async () => {
    const form = await openDeactivation();
    fireEvent.change(within(form).getByLabelText("Nombre"), { target: { value: "Otro nombre" } });
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Los demás cambios de este formulario no se guardan.");
  });

  it("un fallo del servidor deja el error dentro del formulario", async () => {
    patchMode = "server-error";
    const form = await openDeactivation();
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    const alert = await within(form).findByRole("alert");
    expect(alert).toHaveTextContent("No pudimos confirmar el cambio. Puede haber quedado a medias: revisa el estado en la lista y vuelve a intentarlo.");
    expect(alert).not.toHaveTextContent("No se aplicó ningún cambio");
  });

  it("un fallo de red deja el error dentro del formulario", async () => {
    patchMode = "network";
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("no hubo conexión con el servidor");
  });
});

describe("Fondos: desactivar envía solo lo confirmado y el diálogo ya no repite el aviso viejo", () => {
  it("con otros cambios en el formulario solo viajan el id e is_active:false", async () => {
    const form = await openDeactivation();
    fireEvent.change(within(form).getByLabelText("Nombre"), { target: { value: "Otro nombre" } });
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(patches).toEqual([{ fund_id: "f1", is_active: false }]));
  });

  it("el formulario no dice 'se desactiva al pulsar Guardar'", async () => {
    const form = await openDeactivation();
    expect(within(form).queryByText(/se desactiva al pulsar Guardar/)).toBeNull();
  });

  it("un 5xx vuelve a leer la lista", async () => {
    patchMode = "server-error";
    const form = await openDeactivation();
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    const before = listCalls;
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    await within(form).findByRole("alert");
    await waitFor(() => expect(listCalls).toBeGreaterThan(before));
  });
});

describe("Eliminar un fondo: error visible y fecha de borrado (B2, B3)", () => {
  const openRemove = async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    fireEvent.click(within(form).getByRole("button", { name: "Eliminar" }));
    return { form, confirm: await screen.findByRole("alertdialog") };
  };

  it("un fallo de red deja un error visible en el formulario", async () => {
    postMode = "network";
    const { form, confirm } = await openRemove();
    fireEvent.click(within(confirm).getByRole("button", { name: "Eliminar" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("No pudimos confirmar si se logró eliminar el fondo: no hubo conexión con el servidor. Revisa el estado en la lista");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("un 503 dice que pudo quedar a medias y vuelve a leer la lista", async () => {
    postMode = "server-error";
    const { form, confirm } = await openRemove();
    const before = listCalls;
    fireEvent.click(within(confirm).getByRole("button", { name: "Eliminar" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("No pudimos confirmar el cambio. Puede haber quedado a medias");
    await waitFor(() => expect(listCalls).toBeGreaterThan(before));
  });

  it("ya inactivo: en vez de la lista dice que conserva su fecha y el aviso no promete 30 días", async () => {
    fundActive = false;
    const { confirm } = await openRemove();
    expect(confirm).toHaveTextContent("Ya está inactivo. Eliminarlo no cambia su fecha de borrado. Hasta entonces lo puedes reactivar desde Editar.");
    expect(within(confirm).queryAllByRole("listitem")).toHaveLength(0);
    fireEvent.click(within(confirm).getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Fondo eliminado. Conserva su fecha de borrado."));
  });
});
