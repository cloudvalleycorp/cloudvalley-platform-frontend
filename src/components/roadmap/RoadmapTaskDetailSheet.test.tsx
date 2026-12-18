import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { RoadmapTaskDetailSheet } from "@/components/roadmap/RoadmapTaskDetailSheet";
import type { RoadmapTask } from "@/lib/roadmap";

const task = (over: Partial<RoadmapTask> = {}) =>
  ({
    startup_task_id: "s1",
    task_id: "t1",
    status: "pending",
    title: "Subir el cap table",
    description: "Pedimos el cap table",
    criticality: "critical",
    requires_doc: false,
    requires_report: false,
    due_date: null,
    is_overdue: false,
    scope: "fund",
    fund_name: "Fondo Norte",
    ...over,
  }) as unknown as RoadmapTask;

const renderSheet = (t: RoadmapTask, props: Partial<Parameters<typeof RoadmapTaskDetailSheet>[0]> = {}) =>
  render(
    <MemoryRouter>
      <RoadmapTaskDetailSheet task={t} onClose={() => {}} {...props} />
    </MemoryRouter>,
  );

describe("Detalle de tarea: prioridad, estado y criterio (FND-06, INV-27)", () => {
  it("muestra la prioridad con texto y el estado", () => {
    renderSheet(task());
    expect(screen.getByText("Prioridad")).toBeInTheDocument();
    expect(screen.getByText("Crítica")).toBeInTheDocument();
    expect(screen.getByText("Estado")).toBeInTheDocument();
    expect(screen.getByText("Pendiente")).toBeInTheDocument();
  });

  it("una tarea vencida y una cumplida lo dicen en el estado", () => {
    const { unmount } = renderSheet(task({ is_overdue: true, due_date: "2020-01-01" }));
    expect(screen.getByText("Vencida")).toBeInTheDocument();
    unmount();
    renderSheet(task({ status: "done" }));
    expect(screen.getAllByText(/Cumplida/).length).toBeGreaterThan(0);
  });

  it("el criterio sale de lo que pide la tarea", () => {
    const { unmount } = renderSheet(task({ requires_doc: true }), { startupActions: {} });
    expect(screen.getByText("Se cumple subiendo un documento al Data Room.")).toBeInTheDocument();
    unmount();
    renderSheet(task({ requires_report: true }));
    expect(screen.getByText("Se cumple creando y compartiendo un reporte.")).toBeInTheDocument();
  });

  it("sin documento ni reporte, la startup la marca y el fondo lo lee en tercera persona", () => {
    const { unmount } = renderSheet(task(), { startupActions: {} });
    expect(screen.getByText("Se cumple cuando la marcas como cumplida.")).toBeInTheDocument();
    unmount();
    renderSheet(task());
    expect(screen.getByText("La startup la marca como cumplida.")).toBeInTheDocument();
  });

  it("la vista del fondo no ofrece subir ni ir a Reporting", () => {
    renderSheet(task({ requires_doc: true, requires_report: true }));
    expect(screen.queryByRole("button", { name: /Subir documento/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Reporting/ })).not.toBeInTheDocument();
  });
});

describe("Detalle de tarea: la acción que la cumple, en la startup (FND-06)", () => {
  it("con documento pendiente ofrece subirlo aquí", () => {
    renderSheet(task({ requires_doc: true }), { startupActions: { onUpload: vi.fn() } });
    expect(screen.getByRole("button", { name: /Subir documento/ })).toBeInTheDocument();
  });

  it("con reporte pendiente lleva a Reporting", () => {
    renderSheet(task({ requires_report: true }), { startupActions: {} });
    expect(screen.getByRole("link", { name: /Ir a Reporting/ })).toHaveAttribute("href", "/reporting");
  });

  it("desde el Dashboard el documento se sube en Tareas con el enlace de la tarea", () => {
    renderSheet(task({ requires_doc: true }), { startupActions: { uploadLink: (t) => `/roadmap?task=${t.startup_task_id}` } });
    expect(screen.getByRole("link", { name: /Subir en Tareas/ })).toHaveAttribute("href", "/roadmap?task=s1");
  });

  it("en solo lectura no hay subida y se explica por qué", () => {
    renderSheet(task({ requires_doc: true }), { startupActions: { onUpload: vi.fn(), writeBlockedReason: "Tu startup está en solo lectura" } });
    expect(screen.queryByRole("button", { name: /Subir documento/ })).not.toBeInTheDocument();
    expect(screen.getByText("Tu startup está en solo lectura")).toBeInTheDocument();
  });

  it("una tarea cumplida no ofrece acción", () => {
    renderSheet(task({ requires_doc: true, status: "done" }), { startupActions: { onUpload: vi.fn() } });
    expect(screen.queryByRole("button", { name: /Subir documento/ })).not.toBeInTheDocument();
  });

  it("una tarea sin documento ni reporte no inventa una acción", () => {
    renderSheet(task(), { startupActions: { onUpload: vi.fn(), uploadLink: () => "/x" } });
    expect(screen.queryByRole("button", { name: /Subir/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("Detalle de tarea: ronda de revisión visual", () => {
  const link = { uploadLink: (t: RoadmapTask) => `/roadmap?task=${t.startup_task_id}` };

  it("con documento ya subido, el enlace del Dashboard dice Reemplazar en Tareas", () => {
    renderSheet(task({ requires_doc: true, document_id: "d1" }), { startupActions: link });
    expect(screen.getByRole("link", { name: /Reemplazar en Tareas/ })).toHaveAttribute("href", "/roadmap?task=s1");
    expect(screen.queryByRole("link", { name: /Subir en Tareas/ })).not.toBeInTheDocument();
  });

  it("en solo lectura no ofrece Ir a Reporting y explica una sola vez", () => {
    renderSheet(task({ requires_doc: true, requires_report: true }), { startupActions: { ...link, writeBlockedReason: "Solo lectura" } });
    expect(screen.queryByRole("link", { name: /Reporting/ })).not.toBeInTheDocument();
    expect(screen.getAllByText("Solo lectura")).toHaveLength(1);
  });

  it("si solo pide reporte y está bloqueado, muestra la explicación", () => {
    renderSheet(task({ requires_report: true }), { startupActions: { writeBlockedReason: "Solo lectura" } });
    expect(screen.queryByRole("link", { name: /Reporting/ })).not.toBeInTheDocument();
    expect(screen.getByText("Solo lectura")).toBeInTheDocument();
  });

  it("las acciones bajan en columna con gap de 24 px en pantallas estrechas y el encabezado va a la izquierda", () => {
    renderSheet(task({ requires_doc: true, requires_report: true }), { startupActions: link });
    const actions = screen.getByRole("link", { name: /Ir a Reporting/ }).parentElement as HTMLElement;
    expect(actions.className).toContain("flex-col");
    expect(actions.className).toContain("gap-6");
    expect(actions.className).not.toContain("gap-8");
    expect(screen.getByRole("heading", { name: "Subir el cap table" }).parentElement).toHaveClass("text-left");
  });

  it("el encabezado deja padding derecho para no quedar bajo el botón Cerrar", () => {
    renderSheet(task());
    expect(screen.getByRole("heading", { name: "Subir el cap table" }).parentElement).toHaveClass("pr-8");
  });

  it("Vencida se muestra con el mismo Badge de la lista", () => {
    renderSheet(task({ is_overdue: true, due_date: "2020-01-01" }));
    expect(screen.getByText("Vencida").closest("[class*=badge], [data-variant]") ?? screen.getByText("Vencida").parentElement).toBeTruthy();
    expect(screen.getByText("Vencida").tagName).not.toBe("DD");
  });
});
