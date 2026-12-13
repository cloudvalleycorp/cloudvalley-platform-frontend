import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { RoadmapTaskList } from "@/components/roadmap/RoadmapTaskList";
import type { RoadmapTask } from "@/lib/roadmap";

const task = (o: Partial<RoadmapTask>): RoadmapTask => ({
  startup_task_id: "c1_t1",
  task_id: "t1",
  status: "pending",
  pillar_id: null,
  title: "Cap table",
  description: null,
  why_it_matters: null,
  how_to_do_it: null,
  criticality: "recommended",
  requires_doc: false,
  requires_report: false,
  stage_required: null,
  document_id: null,
  document_status: null,
  due_date: null,
  is_overdue: false,
  related_report_id: null,
  related_document_id: null,
  requested_by_user_id: "i1",
  requested_by_name: "Ana",
  created_at: null,
  ...o,
});

const renderList = (tasks: RoadmapTask[], props: Partial<React.ComponentProps<typeof RoadmapTaskList>> = {}) =>
  render(
    <MemoryRouter>
      <RoadmapTaskList tasks={tasks} onOpenTask={() => {}} readOnly {...props} />
    </MemoryRouter>,
  );

describe("RoadmapTaskList: evidencia y reapertura", () => {
  it("evidence_not_shared muestra el aviso en una cumplida", () => {
    renderList([task({ status: "done", evidence_not_shared: true })]);
    expect(screen.getByText("El documento o reporte que cumplió esta tarea no está compartido con el fondo, por eso no se puede abrir.")).toBeInTheDocument();
  });
  it("una pendiente reabierta muestra quién y cuándo", () => {
    renderList([task({ reopened_at: "2026-11-05T15:00:00Z", reopened_by_name: "Ana" })]);
    expect(screen.getByText(/Reabierta el 5 de noviembre de 2026 por Ana/)).toBeInTheDocument();
  });
});

describe("RoadmapTaskList (pestaña Tasks de la startup)", () => {
  it("el fondo ve editar y cancelar cuando el servidor devuelve requested_by_user_id", () => {
    const onEdit = vi.fn();
    const onCancel = vi.fn();
    renderList([task({})], { onEditTask: onEdit, onCancelTask: onCancel });
    fireEvent.click(screen.getByRole("button", { name: "Editar Cap table" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar tarea Cap table" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("sin requested_by_user_id no hay editar ni cancelar", () => {
    renderList([task({ requested_by_user_id: null })], { onEditTask: vi.fn(), onCancelTask: vi.fn() });
    expect(screen.queryByRole("button", { name: "Editar Cap table" })).not.toBeInTheDocument();
  });

  it("una cumplida muestra cuándo y quién y se puede reabrir", () => {
    const onReopen = vi.fn();
    renderList([task({ status: "done", completed_at: "2026-11-03T15:00:00Z", completed_by_name: "Lu" })], { onReopenTask: onReopen });
    expect(screen.getByText(/Cumplida el 3 de noviembre de 2026 por Lu/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reabrir Cap table" }));
    expect(onReopen).toHaveBeenCalledTimes(1);
  });

  it("una pendiente no ofrece Reabrir", () => {
    renderList([task({})], { onReopenTask: vi.fn() });
    expect(screen.queryByRole("button", { name: /Reabrir/ })).not.toBeInTheDocument();
  });
});
