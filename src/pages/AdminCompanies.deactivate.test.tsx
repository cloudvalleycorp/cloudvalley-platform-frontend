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
let patchMode: "ok" | "server-error" | "network" | "legible-503" | "partial";
let postMode: "ok" | "server-error" | "network";
let posts: Record<string, unknown>[];
let listCalls: number;

beforeEach(() => {
  patches = [];
  posts = [];
  listCalls = 0;
  patchMode = "ok";
  postMode = "ok";
  companies = [{ company_id: "c1", name: "Acme Test", is_active: true, is_demo: false }];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    if (init?.method === "PATCH") {
      patches.push(JSON.parse(String(init.body)));
      if (patchMode === "network") throw new TypeError("network");
      if (patchMode === "server-error") return json({ error: "boom" }, 500);
      if (patchMode === "legible-503") return json({ error: "El servicio está ocupado. Espera un minuto." }, 503);
      if (patchMode === "partial") {
        const ids = JSON.parse(String(init.body)).company_ids ?? [];
        return json({ results: ids.map((id: string, i: number) => ({ id, success: i > 0 })) });
      }
      return json({ message: "ok", results: (JSON.parse(String(init.body)).company_ids ?? []).map((id: string) => ({ id, success: true })) });
    }
    if (init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)));
      if (postMode === "network") throw new TypeError("network");
      if (postMode === "server-error") return json({ error: "boom" }, 503);
      return json({ message: "ok" });
    }
    if (String(u).includes("list-companies")) {
      listCalls += 1;
      return json({ companies });
    }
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
    // B5: solo el id y is_active:false; el nombre y la marca demo no viajan.
    expect(patches[0]).toEqual({ company_id: "c1", is_active: false });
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
    const alert = await within(form).findByRole("alert");
    // B4: un 5xx al desactivar no afirma que no se aplicó nada: pudo quedar a medias.
    expect(alert).toHaveTextContent("No pudimos confirmar el cambio. Puede haber quedado a medias: revisa el estado en la lista y vuelve a intentarlo.");
    expect(alert).not.toHaveTextContent("No se aplicó ningún cambio");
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

describe("Desactivar: el 5xx no promete que no pasó nada y la lista se vuelve a leer (B4, B5)", () => {
  it("refresca la lista también cuando falla", async () => {
    patchMode = "server-error";
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    fireEvent.click(within(form).getByRole("switch", { name: "Startup activa" }));
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    const before = listCalls;
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    await within(form).findByRole("alert");
    await waitFor(() => expect(listCalls).toBeGreaterThan(before));
  });

  it("si el servidor manda un mensaje legible en el 503, se muestra ese", async () => {
    patchMode = "legible-503";
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    fireEvent.click(within(form).getByRole("switch", { name: "Startup activa" }));
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("El servicio está ocupado. Espera un minuto.");
  });

  it("al desactivar desde el formulario con otros cambios, el nombre y la marca demo no viajan", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    fireEvent.change(within(form).getByLabelText("Nombre"), { target: { value: "Otro nombre" } });
    fireEvent.click(within(form).getByRole("switch", { name: "Startup activa" }));
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(patches).toEqual([{ company_id: "c1", is_active: false }]));
  });

  it("un 5xx al guardar otros cambios (sin tocar 'Activa') conserva el texto de siempre", async () => {
    patchMode = "server-error";
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("No se pudo guardar los cambios de la startup porque el servidor falló");
  });
});

describe("Eliminar una startup: error visible, lista refrescada y fecha de borrado (B2, B3)", () => {
  const openRemove = async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    fireEvent.click(within(form).getByRole("button", { name: "Eliminar" }));
    return { form, confirm: await screen.findByRole("alertdialog") };
  };

  it("un fallo de red deja un error visible en el formulario y cierra la confirmación", async () => {
    postMode = "network";
    const { form, confirm } = await openRemove();
    fireEvent.click(within(confirm).getByRole("button", { name: "Eliminar" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("No pudimos confirmar si se logró eliminar la startup: no hubo conexión con el servidor. Revisa el estado en la lista");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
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

  it("activa: lista las consecuencias y el aviso promete 30 días", async () => {
    const { confirm } = await openRemove();
    expect(confirm).toHaveTextContent("se borra definitivamente en 30 días");
    fireEvent.click(within(confirm).getByRole("button", { name: "Eliminar" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Startup desactivada. Se borra definitivamente en 30 días; hasta entonces la puedes reactivar desde Editar."),
    );
  });

  it("ya inactiva: en vez de la lista dice que conserva su fecha y el aviso no promete 30 días", async () => {
    companies = [{ company_id: "c1", name: "Vieja Test", is_active: false, is_demo: false }];
    const { confirm } = await openRemove();
    expect(confirm).toHaveTextContent("Ya está inactiva. Eliminarla no cambia su fecha de borrado. Hasta entonces la puedes reactivar desde Editar.");
    expect(within(confirm).queryAllByRole("listitem")).toHaveLength(0);
    fireEvent.click(within(confirm).getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Startup eliminada. Conserva su fecha de borrado."));
    expect(toast.success).not.toHaveBeenCalledWith(expect.stringContaining("30 días"));
  });
});

describe("Acciones en bloque: avisos, inactivas y selección sin activas (B2, B6)", () => {
  const twoActive = [
    { company_id: "c1", name: "Acme Test", is_active: true, is_demo: false },
    { company_id: "c2", name: "Beta Test", is_active: true, is_demo: false },
  ];
  const bar = () => screen.getByRole("region", { name: "Acciones sobre la selección" });

  it("éxito: dice cuántas, cuándo se borran y cómo reactivarlas", async () => {
    companies = twoActive;
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    fireEvent.click(within(bar()).getByRole("button", { name: "Desactivar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("2 startups desactivadas. Se borran definitivamente en 30 días; hasta entonces las puedes reactivar desde Editar."),
    );
  });

  it("fallo parcial: nombra las startups que no se pudieron desactivar", async () => {
    companies = twoActive;
    patchMode = "partial";
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    fireEvent.click(within(bar()).getByRole("button", { name: "Desactivar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No pudimos desactivar 1 startup: Acme Test. Vuelve a intentarlo.", expect.objectContaining({ duration: expect.any(Number) })));
  });

  it("un 5xx del bloque no afirma que no se aplicó nada y vuelve a leer la lista", async () => {
    companies = twoActive;
    patchMode = "server-error";
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    fireEvent.click(within(bar()).getByRole("button", { name: "Desactivar" }));
    const before = listCalls;
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("No pudimos confirmar el cambio. Puede haber quedado a medias: revisa el estado en la lista y vuelve a intentarlo.", { duration: 12000 }),
    );
    await waitFor(() => expect(listCalls).toBeGreaterThan(before));
  });

  it("sin ninguna activa en la selección avisa en vez de no hacer nada", async () => {
    companies = [{ company_id: "c2", name: "Vieja Test", is_active: false, is_demo: false }];
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    fireEvent.click(within(bar()).getByRole("button", { name: "Desactivar" }));
    expect(toast.info).toHaveBeenCalledWith("Ninguna de las seleccionadas está activa.");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(patches).toHaveLength(0);
  });

  it("eliminar con inactivas en la selección suma que conservan su fecha y el aviso separa los plazos", async () => {
    companies = [
      { company_id: "c1", name: "Acme Test", is_active: true, is_demo: false },
      { company_id: "c2", name: "Vieja Test", is_active: false, is_demo: false },
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    fireEvent.click(within(bar()).getByRole("button", { name: "Eliminar" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Las que ya están inactivas conservan su fecha de borrado.");
    fireEvent.click(within(confirm).getByRole("button", { name: "Eliminar" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "2 startups eliminadas. Las que estaban activas se borran definitivamente en 30 días; las que ya estaban inactivas conservan su fecha de borrado.",
      ),
    );
  });

  it("eliminar solo activas no menciona fechas conservadas", async () => {
    companies = twoActive;
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    fireEvent.click(within(bar()).getByRole("button", { name: "Eliminar" }));
    expect(await screen.findByRole("alertdialog")).not.toHaveTextContent("conservan su fecha");
  });
  it("eliminar solo inactivas: sin lista de consecuencias y dice que conservan su fecha", async () => {
    companies = [
      { company_id: "c2", name: "Vieja Test", is_active: false, is_demo: false },
      { company_id: "c3", name: "Otra Test", is_active: false, is_demo: false },
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    fireEvent.click(within(bar()).getByRole("button", { name: "Eliminar" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Ya están inactivas. Eliminarlas no cambia su fecha de borrado. Hasta entonces las puedes reactivar desde Editar.");
    expect(confirm).not.toHaveTextContent("Para cada una:");
    expect(confirm).not.toHaveTextContent("Sus miembros se desvinculan");
  });

  it("eliminar una sola inactiva usa el singular", async () => {
    companies = [{ company_id: "c2", name: "Vieja Test", is_active: false, is_demo: false }];
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    fireEvent.click(within(bar()).getByRole("button", { name: "Eliminar" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Ya está inactiva. Eliminarla no cambia su fecha de borrado. Hasta entonces la puedes reactivar desde Editar.");
  });

  it("eliminar con mezcla: la lista de consecuencias es solo de las activas", async () => {
    companies = [
      { company_id: "c1", name: "Acme Test", is_active: true, is_demo: false },
      { company_id: "c2", name: "Vieja Test", is_active: false, is_demo: false },
    ];
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    fireEvent.click(within(bar()).getByRole("button", { name: "Eliminar" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Para las que están activas:");
    expect(confirm).not.toHaveTextContent("Para cada una:");
  });

  it("un 5xx al eliminar en bloque no afirma que no se eliminó: pide revisar la lista", async () => {
    companies = twoActive;
    postMode = "server-error";
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    fireEvent.click(within(bar()).getByRole("button", { name: "Eliminar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Eliminar" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "No pudimos confirmar la eliminación de 2 startups: Acme Test, Beta Test. Revisa su estado en la lista y vuelve a intentarlo.",
        expect.objectContaining({ duration: expect.any(Number) }),
      ),
    );
  });
});
