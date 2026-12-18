import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ActionCenterSection } from "@/components/dashboard/ActionCenterSection";
import type { RoadmapTask } from "@/lib/roadmap";

const task = (over: Partial<RoadmapTask>) =>
  ({ startup_task_id: "s1", task_id: "t1", status: "pending", title: "Subir el cap table", due_date: null, is_overdue: false, scope: "fund", fund_name: "Fondo Norte", ...over }) as unknown as RoadmapTask;

const renderIt = (tasks: RoadmapTask[], onToggleDone = vi.fn(), onOpenTask = vi.fn()) => {
  render(
    <MemoryRouter>
      <ActionCenterSection tasks={tasks} loading={false} onToggleDone={onToggleDone} onOpenTask={onOpenTask} />
    </MemoryRouter>,
  );
  return onToggleDone;
};

const renderOpen = (tasks: RoadmapTask[]) => {
  const onOpenTask = vi.fn();
  renderIt(tasks, vi.fn(), onOpenTask);
  return onOpenTask;
};

describe("Qué tengo pendiente: cumplir una tarea del fondo (FND-05)", () => {
  it("una tarea del fondo pide confirmación y no se cumple con un solo clic", async () => {
    const onToggleDone = renderIt([task({})]);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(onToggleDone).not.toHaveBeenCalled();
    expect(screen.getByText(/Es definitivo: solo el fondo puede volver a abrirla/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Marcar como cumplida" }));
    await waitFor(() => expect(onToggleDone).toHaveBeenCalledTimes(1));
  });

  it("cancelar la confirmación no cumple la tarea", () => {
    const onToggleDone = renderIt([task({})]);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onToggleDone).not.toHaveBeenCalled();
  });
});

describe("Qué tengo pendiente: orden global y prioridad (FND-04)", () => {
  const many = (n: number, over: (i: number) => Partial<RoadmapTask>) =>
    Array.from({ length: n }, (_, i) => task({ startup_task_id: `s${i}`, title: `Tarea ${i}`, ...over(i) }));

  it("una vencida de un grupo tardío entra en las 8 aunque los primeros grupos tengan muchas sin fecha", () => {
    const tasks = [
      task({ startup_task_id: "v0", title: "Vencida de Alfa", scope: "fund", fund_id: "a", fund_name: "Alfa", due_date: "2026-01-02", is_overdue: true }),
      ...many(9, (i) => ({ scope: "fund", fund_id: "a", fund_name: "Alfa", title: `Sin fecha ${i}` })),
      task({ startup_task_id: "v1", title: "Vencida de Zeta", scope: "fund", fund_id: "z", fund_name: "Zeta", due_date: "2026-01-01", is_overdue: true }),
    ];
    renderIt(tasks);
    expect(screen.getByText("Vencida de Zeta")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(8);
    expect(screen.getByText("Ver las 3 restantes en Tareas")).toBeInTheDocument();
    // Alfa tiene vencida elegida y va primero por orden de grupos (alfabético); Zeta le sigue.
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Alfa", "Zeta"]);
  });

  it("Mis tareas puede quedar fuera si hay 8 vencidas de fondos", () => {
    const tasks = [
      ...many(8, (i) => ({ scope: "fund", fund_id: "a", fund_name: "Alfa", due_date: "2026-01-01", is_overdue: true, title: `Vencida ${i}` })),
      task({ startup_task_id: "m1", title: "Propia", scope: "startup" }),
    ];
    renderIt(tasks);
    expect(screen.queryByText("Propia")).not.toBeInTheDocument();
    expect(screen.queryByText("Mis tareas")).not.toBeInTheDocument();
  });

  it("la pill lleva Crítica solo si es Crítica, junto al vencimiento; Recomendada y Opcional solo el vencimiento", () => {
    const soon = new Date(Date.now() + 3 * 86400000);
    const iso = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, "0")}-${String(soon.getDate()).padStart(2, "0")}`;
    renderIt([
      task({ startup_task_id: "a", title: "A", criticality: "critical", due_date: iso }),
      task({ startup_task_id: "b", title: "B", criticality: "recommended", due_date: iso }),
      task({ startup_task_id: "c", title: "C", criticality: "optional" }),
      task({ startup_task_id: "d", title: "D", criticality: "critical" }),
    ]);
    expect(screen.getByText("Crítica · Vence en 3 días")).toBeInTheDocument();
    expect(screen.getByText("Vence en 3 días")).toBeInTheDocument();
    expect(screen.getByText("Crítica")).toBeInTheDocument();
    expect(screen.queryByText(/Recomendada|Opcional/)).not.toBeInTheDocument();
  });

  it("la vencida usa el tono warning y lleva Crítica en la pill", () => {
    const old = new Date(Date.now() - 2 * 86400000);
    const iso = `${old.getFullYear()}-${String(old.getMonth() + 1).padStart(2, "0")}-${String(old.getDate()).padStart(2, "0")}`;
    renderIt([task({ criticality: "critical", due_date: iso, is_overdue: true })]);
    const pill = screen.getByText("Crítica · Vencida hace 2 días");
    expect(`${pill.className} ${pill.parentElement?.className ?? ""}`).toMatch(/warning/);
  });
});

describe("Qué tengo pendiente: abrir una tarea (FND-33)", () => {
  it("abrir el título avisa a la pantalla con la tarea y no navega a Roadmap", () => {
    const t = task({});
    const onOpenTask = renderOpen([t]);
    fireEvent.click(screen.getByText("Subir el cap table"));
    expect(onOpenTask).toHaveBeenCalledWith(t);
  });
});
