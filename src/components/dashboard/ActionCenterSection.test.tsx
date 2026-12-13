import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ActionCenterSection } from "@/components/dashboard/ActionCenterSection";
import type { RoadmapTask } from "@/lib/roadmap";

const task = (over: Partial<RoadmapTask>) =>
  ({ startup_task_id: "s1", task_id: "t1", status: "pending", title: "Subir el cap table", due_date: null, is_overdue: false, scope: "fund", fund_name: "Fondo Norte", ...over }) as unknown as RoadmapTask;

const renderIt = (tasks: RoadmapTask[], onToggleDone = vi.fn()) => {
  render(
    <MemoryRouter>
      <ActionCenterSection tasks={tasks} loading={false} onToggleDone={onToggleDone} />
    </MemoryRouter>,
  );
  return onToggleDone;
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
