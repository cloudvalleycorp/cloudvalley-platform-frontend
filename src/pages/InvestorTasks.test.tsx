import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorTasks from "@/pages/InvestorTasks";

vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn() } }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, fund_id: "f1", portfolio_company_ids: ["c1", "c2"], portfolio_company_names: ["Acme", "Beta"], email: "a@b.c" }),
}));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: (cs: { id: string; name: string }[]) => ({
    segments: [],
    segmentsLoading: false,
    selectedSegmentId: undefined,
    setSelectedSegmentId: vi.fn(),
    filteredCompanies: cs,
  }),
}));
vi.mock("@/hooks/useDeleteStartupTask", () => ({ useDeleteStartupTask: () => ({ deleteTask: vi.fn(), deleting: false }) }));
const dialogProps = vi.hoisted(() => ({ calls: [] as Record<string, unknown>[] }));
vi.mock("@/components/roadmap/AddRoadmapTaskDialog", () => ({
  AddRoadmapTaskDialog: (p: Record<string, unknown>) => {
    dialogProps.calls.push(p);
    return p.open ? <p>dialogo: {String(p.title)}</p> : null;
  },
}));
const reopen = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/hooks/useReopenTask", () => ({ useReopenTask: () => ({ reopenTask: reopen.fn, reopening: false }) }));
const tasks = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const hookCalls = vi.hoisted(() => ({ params: [] as Record<string, unknown>[] }));
vi.mock("@/hooks/usePortfolioTasks", () => ({
  usePortfolioTasks: (p: Record<string, unknown>) => {
    hookCalls.params.push(p);
    return tasks.v;
  },
}));

function Where() {
  const l = useLocation();
  return <output data-testid="url">{l.pathname + l.search}</output>;
}

const renderPage = (url = "/tasks") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <Where />
        <InvestorTasks />
      </MemoryRouter>
    </QueryClientProvider>
  );

beforeEach(() => {
  tasks.v = { tasks: [], total: 0, loading: false, isError: false, errorStatus: null, retry: vi.fn() };
  dialogProps.calls = [];
  hookCalls.params = [];
  reopen.fn = vi.fn().mockResolvedValue(true);
});

describe("InvestorTasks: errores y vacío", () => {
  it("si falla la lista de tareas muestra el aviso con Reintentar, no 'Sin tareas aquí'", () => {
    tasks.v = { ...tasks.v, isError: true, errorStatus: 500 };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar las tareas");
    expect(screen.queryByText("Sin tareas aquí.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(tasks.v.retry).toHaveBeenCalledTimes(1);
  });

  it("sin errores y sin tareas explica y ofrece Pedir una tarea", () => {
    renderPage("/tasks?filtro=all");
    expect(screen.getByText("Todavía no has pedido tareas.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Pedir una tarea" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("InvestorTasks: vacío del primer uso (FND-04)", () => {
  it("sin parámetros y sin tareas dice No hay tareas pendientes y no ofrece Quitar filtros", () => {
    renderPage("/tasks");
    expect(screen.getByText("No hay tareas pendientes.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Quitar filtros" })).not.toBeInTheDocument();
    expect(screen.queryByText("Sin tareas aquí.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver todas" }));
    expect(screen.getByTestId("url")).toHaveTextContent("/tasks?filtro=all");
  });
  it("con ?filtro=all y sin tareas dice Todavía no has pedido tareas", () => {
    renderPage("/tasks?filtro=all");
    expect(screen.getByText("Todavía no has pedido tareas.")).toBeInTheDocument();
    expect(screen.queryByText("No hay tareas pendientes.")).not.toBeInTheDocument();
  });
  it("con prioridad elegida y sin resultados dice Sin tareas aquí con Quitar filtros", () => {
    renderPage("/tasks?prioridad=critical");
    expect(screen.getByText("Sin tareas aquí.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Quitar filtros" })).toBeInTheDocument();
  });
});

describe("InvestorTasks: el filtro vive en ?filtro= (M32)", () => {
  it("abre en el filtro del enlace", () => {
    renderPage("/tasks?filtro=done");
    expect(screen.getByTestId("url")).toHaveTextContent("/tasks?filtro=done");
    expect(screen.getByRole("button", { name: "Cumplidas" })).toHaveAttribute("aria-current", "true");
  });
  it("un filtro inválido muestra las pendientes", () => {
    renderPage("/tasks?filtro=zzz");
    expect(screen.getByRole("button", { name: "Pendientes" })).toHaveAttribute("aria-current", "true");
  });
});

const mk = (o: Record<string, unknown>) => ({
  startup_task_id: "c1_t1",
  task_id: "t1",
  company_id: "c1",
  company_name: "Acme",
  title: "Cap table",
  status: "pending",
  criticality: "recommended",
  due_date: null,
  is_overdue: false,
  created_at: null,
  requested_by_user_id: "i1",
  requested_by_name: "Ana",
  related_report_id: null,
  related_document_id: null,
  ...o,
});

describe("InvestorTasks: agrupada por startup (D83)", () => {
  beforeEach(() => {
    tasks.v = {
      ...tasks.v,
      total: 3,
      tasks: [
        mk({}),
        mk({ startup_task_id: "c2_t2", task_id: "t2", company_id: "c2", company_name: "Beta", title: "Deck", is_overdue: true, due_date: "2026-01-01" }),
        mk({ startup_task_id: "c1_t3", task_id: "t3", title: "Hecha", status: "done", completed_at: "2026-11-03T15:00:00Z" }),
      ],
    };
  });

  it("un grupo por startup, la de tareas vencidas primero", () => {
    renderPage();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Beta", "Acme"]);
    expect(screen.queryByText("Hecha")).not.toBeInTheDocument(); // filtro por defecto: pendientes
  });

  it("el título de la tarea hace wrap y no se corta con puntos suspensivos (D-11)", () => {
    renderPage();
    const title = screen.getByText("Cap table");
    expect(title.className).toContain("break-words");
    expect(title.className).not.toContain("truncate");
  });

  it("'Todas' muestra las cumplidas con su fecha y Reabrir las reabre", async () => {
    renderPage("/tasks?filtro=all");
    expect(screen.getByText(/Cumplida el 3 de noviembre de 2026/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reabrir Hecha" }));
    await waitFor(() => expect(reopen.fn).toHaveBeenCalledWith("c1", "c1_t3"));
  });

  it("en estrecho Reabrir baja a su propia línea y no queda en la primera con Editar y Cancelar (no le quita ancho al título)", () => {
    renderPage("/tasks?filtro=all");
    const reabrir = screen.getByRole("button", { name: "Reabrir Hecha" });
    expect(reabrir.className).toContain("max-sm:order-4");
    expect(reabrir.className).toContain("max-sm:self-start");
    // El bloque de acciones no es una caja en estrecho: Reabrir se reordena como elemento de la fila.
    expect(reabrir.parentElement!.className).toContain("max-sm:contents");
  });

  it("evidence_not_shared: avisa que no está compartido y no lleva a una evidencia", () => {
    tasks.v = {
      ...tasks.v,
      tasks: [mk({ startup_task_id: "c1_t3", task_id: "t3", title: "Hecha", status: "done", evidence_not_shared: true, related_document_id: "d1" })],
    };
    renderPage("/tasks?filtro=all");
    expect(screen.getByText(/El documento o reporte que cumplió esta tarea no está compartido con el fondo, por eso no se puede abrir/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Hecha"));
    expect(screen.getByTestId("url")).toHaveTextContent("/companies/c1?tab=tasks");
  });

  it("si Reabrir falla (409), igual se refresca la lista", async () => {
    reopen.fn = vi.fn().mockResolvedValue(false);
    renderPage("/tasks?filtro=all");
    fireEvent.click(screen.getByRole("button", { name: "Reabrir Hecha" }));
    await waitFor(() => expect(reopen.fn).toHaveBeenCalled());
  });

  it("editar abre el diálogo con el id real de la tarea, no el compuesto", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Editar Cap table" }));
    const edit = dialogProps.calls.filter((c) => c.task).pop();
    expect((edit?.task as { task_id: string }).task_id).toBe("t1");
  });

  it("Pedir una tarea abre el diálogo de alta", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Pedir una tarea" }));
    expect(screen.getByText("dialogo: Pedir una tarea")).toBeInTheDocument();
  });

  it("avisa cuando el servidor tiene más tareas que las que se muestran", () => {
    tasks.v = { ...tasks.v, total: 250 };
    renderPage();
    expect(screen.getByText(/Mostramos las primeras 3 de 250 tareas/)).toBeInTheDocument();
  });

  it("cancelar pide confirmación explicando el alcance", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar tarea Cap table" }));
    expect(screen.getByText(/deja de verse para las dos partes/)).toBeInTheDocument();
  });
});

describe("InvestorTasks: prioridad y startup en el servidor (INV-28)", () => {
  const last = () => hookCalls.params[hookCalls.params.length - 1];

  it("los filtros viajan al servidor con los nombres exactos: criticality, company_ids y status", () => {
    renderPage("/tasks?prioridad=critical&startup=c2");
    expect(last()).toMatchObject({ criticality: "critical", company_ids: ["c2"], status: "pending" });
  });

  it("Cumplidas pide status=done; Todas no manda status; Vencidas pide las pendientes", () => {
    renderPage("/tasks?filtro=done");
    expect(last()).toMatchObject({ status: "done" });
    expect(last().criticality).toBeUndefined();
    expect(last().company_ids).toBeUndefined();
    hookCalls.params = [];
    renderPage("/tasks?filtro=all");
    expect(last().status).toBeUndefined();
    hookCalls.params = [];
    renderPage("/tasks?filtro=overdue");
    expect(last()).toMatchObject({ status: "pending" });
  });

  it("una prioridad inválida avisa y no se manda al servidor", () => {
    renderPage("/tasks?prioridad=urgente");
    expect(last().criticality).toBeUndefined();
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining("urgente"));
  });

  it("una prioridad inválida se quita de la URL sin agregar historial", async () => {
    renderPage("/tasks?prioridad=xxx");
    await waitFor(() => expect(screen.getByTestId("url")).not.toHaveTextContent("prioridad="));
  });

  it("una startup que no es del portfolio avisa, se quita de la URL y no se pide", async () => {
    renderPage("/tasks?startup=zzz");
    expect(last().company_ids).toBeUndefined();
    await waitFor(() => expect(screen.getByTestId("url")).toHaveTextContent("/tasks"));
    expect(screen.getByTestId("url")).not.toHaveTextContent("startup=");
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining("No encontramos esa startup"));
  });

  it("sin resultados con filtro muestra Sin tareas aquí con Quitar filtros, que limpia todo", async () => {
    renderPage("/tasks?prioridad=optional&startup=c1");
    expect(screen.getByText("Sin tareas aquí.")).toBeInTheDocument();
    expect(screen.queryByText("Todavía no has pedido tareas.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    await waitFor(() => expect(screen.getByTestId("url")).toHaveTextContent("/tasks?filtro=all"));
    expect(screen.getByTestId("url")).not.toHaveTextContent("prioridad");
    expect(screen.getByTestId("url")).not.toHaveTextContent("startup=");
  });

  it("con la pestaña Vencidas la cabecera cuenta solo las vencidas", () => {
    tasks.v = {
      ...tasks.v,
      total: 3,
      tasks: [mk({}), mk({ startup_task_id: "c1_t5", task_id: "t5", is_overdue: true, due_date: "2026-01-01" }), mk({ startup_task_id: "c1_t6", task_id: "t6", is_overdue: true, due_date: "2026-01-02" })],
    };
    const { container } = renderPage("/tasks?filtro=overdue");
    expect(container.textContent).toContain("2 vencidas.");
    expect(container.textContent).not.toContain("pendientes ·");
  });

  it("la fila ancla las acciones a la derecha y deja que las pastillas envuelvan (390 px)", () => {
    tasks.v = { ...tasks.v, total: 1, tasks: [mk({ criticality: "critical", is_overdue: true, due_date: "2026-01-01" })] };
    renderPage();
    const del = screen.getByRole("button", { name: "Cancelar tarea Cap table" });
    expect(del.parentElement!.className).toContain("shrink-0");
    const pills = screen.getByText("Crítica").closest("div")!;
    expect(pills.className).toContain("min-w-0");
    expect(pills.className).toContain("flex-wrap");
    expect(pills.contains(del)).toBe(false);
  });

  it("por debajo de sm las acciones suben a la primera línea con el título y las pastillas van en su propia línea debajo", () => {
    tasks.v = { ...tasks.v, total: 1, tasks: [mk({ criticality: "critical", is_overdue: true, due_date: "2026-01-01" })] };
    renderPage();
    const del = screen.getByRole("button", { name: "Cancelar tarea Cap table" });
    const actions = del.parentElement!;
    const pills = screen.getByText("Crítica").closest("div")!;
    const container = actions.parentElement!;
    const title = screen.getByText("Cap table").closest("button")!;
    // El contenedor y el bloque de acciones dejan de ser cajas en estrecho: sus hijos pasan a ser elementos de la fila.
    expect(container.className).toContain("max-sm:contents");
    expect(actions.className).toContain("max-sm:contents");
    // Editar y Cancelar quedan en la primera línea, a la derecha del título.
    expect(del.className).toContain("max-sm:order-2");
    expect(del.className).toContain("max-sm:self-start");
    expect(screen.getByRole("button", { name: "Editar Cap table" }).className).toContain("max-sm:order-2");
    // Desde sm el contenedor se empuja al borde derecho: el reparto no depende del ancho de las pastillas.
    expect(container.className).toContain("sm:ml-auto");
    expect(pills.className).toContain("max-sm:order-3");
    expect(pills.className).toContain("max-sm:basis-full");
    // El título ya no ocupa la línea entera: deja sitio a las acciones.
    expect(title.className).toContain("flex-1");
    expect(title.className).not.toContain("basis-full");
  });

  it("la prioridad Crítica lleva ícono y Recomendada no; los contadores dicen que son del filtro", () => {
    tasks.v = {
      ...tasks.v,
      total: 2,
      tasks: [mk({ criticality: "critical", title: "Urgente" }), mk({ startup_task_id: "c1_t9", task_id: "t9", title: "Normal" })],
    };
    const { container } = renderPage("/tasks?prioridad=critical");
    const rowOf = (title: string) => screen.getByText(title).closest("button")!.parentElement!;
    const badge = (title: string, label: string) => within(rowOf(title)).getByText(label).parentElement!;
    expect(badge("Urgente", "Crítica").querySelector("svg")).not.toBeNull();
    expect(badge("Normal", "Recomendada").querySelector("svg")).toBeNull();
    expect(container.textContent).toContain("2 pendientes · 0 vencidas con los filtros elegidos");
  });
});
