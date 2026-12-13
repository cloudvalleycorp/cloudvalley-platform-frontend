import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorTasks from "@/pages/InvestorTasks";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, fund_id: "f1", portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], email: "a@b.c" }),
}));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: () => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn() }),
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
vi.mock("@/hooks/usePortfolioTasks", () => ({ usePortfolioTasks: () => tasks.v }));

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
    renderPage();
    expect(screen.getByText("Todavía no has pedido tareas.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Pedir una tarea" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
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
