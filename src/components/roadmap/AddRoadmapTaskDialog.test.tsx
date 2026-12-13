import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AddRoadmapTaskDialog } from "@/components/roadmap/AddRoadmapTaskDialog";

const upsert = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/hooks/useRoadmapCatalogMutations", () => ({ useRoadmapCatalogMutations: () => ({ upsertTask: upsert.fn }) }));

const companies = [
  { id: "c1", name: "Acme" },
  { id: "c2", name: "Beta" },
];

beforeEach(() => {
  upsert.fn = vi.fn().mockResolvedValue(true);
});

describe("AddRoadmapTaskDialog: sin pilares (D83)", () => {
  it("no pide pilar y pide título y al menos una startup", async () => {
    render(<AddRoadmapTaskDialog audience="startup" open onOpenChange={() => {}} title="Pedir una tarea" description="d" onSaved={() => {}} companies={companies} />);
    expect(screen.queryByText("Pilar")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pedir tarea" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Pon un título");
    fireEvent.change(screen.getByPlaceholderText(/cap table/i), { target: { value: "Subir cap table" } });
    fireEvent.click(screen.getByRole("button", { name: "Pedir tarea" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Elige al menos una startup");
    expect(upsert.fn).not.toHaveBeenCalled();
  });

  it("crea con los destinos elegidos, sin pillar_id, y avisa el email", async () => {
    const onSaved = vi.fn();
    render(<AddRoadmapTaskDialog audience="startup" open onOpenChange={() => {}} title="Pedir una tarea" description="d" onSaved={onSaved} companies={companies} />);
    fireEvent.change(screen.getByPlaceholderText(/cap table/i), { target: { value: "Subir cap table" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Acme" }));
    expect(screen.getByText(/Le avisamos por correo a Acme/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pedir tarea" }));
    await waitFor(() => expect(upsert.fn).toHaveBeenCalledTimes(1));
    const body = upsert.fn.mock.calls[0][0];
    expect(body).not.toHaveProperty("pillar_id");
    expect(body).toMatchObject({ title: "Subir cap table", target_startup_ids: ["c1"] });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it("si el servidor falla no da por guardado ni cierra", async () => {
    upsert.fn = vi.fn().mockResolvedValue(false);
    const onSaved = vi.fn();
    const onOpenChange = vi.fn();
    render(<AddRoadmapTaskDialog audience="startup" open onOpenChange={onOpenChange} title="t" description="d" onSaved={onSaved} />);
    fireEvent.change(screen.getByPlaceholderText(/cap table/i), { target: { value: "Mi tarea" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar tarea" }));
    await waitFor(() => expect(upsert.fn).toHaveBeenCalled());
    expect(onSaved).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("al crear manda un client_request_id válido y lo reutiliza en el reintento", async () => {
    upsert.fn = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(<AddRoadmapTaskDialog audience="startup" open onOpenChange={() => {}} title="t" description="d" onSaved={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText(/cap table/i), { target: { value: "Mi tarea" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar tarea" }));
    await waitFor(() => expect(upsert.fn).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Agregar tarea" }));
    await waitFor(() => expect(upsert.fn).toHaveBeenCalledTimes(2));
    const first = upsert.fn.mock.calls[0][0].client_request_id as string;
    const second = upsert.fn.mock.calls[1][0].client_request_id as string;
    expect(first).toMatch(/^[A-Za-z0-9._-]{1,64}$/);
    expect(second).toBe(first);
  });

  it("cada apertura del diálogo genera un client_request_id nuevo", async () => {
    const { rerender } = render(<AddRoadmapTaskDialog audience="startup" open onOpenChange={() => {}} title="t" description="d" onSaved={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText(/cap table/i), { target: { value: "Mi tarea" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar tarea" }));
    await waitFor(() => expect(upsert.fn).toHaveBeenCalledTimes(1));
    rerender(<AddRoadmapTaskDialog audience="startup" open={false} onOpenChange={() => {}} title="t" description="d" onSaved={() => {}} />);
    rerender(<AddRoadmapTaskDialog audience="startup" open onOpenChange={() => {}} title="t" description="d" onSaved={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText(/cap table/i), { target: { value: "Otra tarea" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar tarea" }));
    await waitFor(() => expect(upsert.fn).toHaveBeenCalledTimes(2));
    expect(upsert.fn.mock.calls[1][0].client_request_id).not.toBe(upsert.fn.mock.calls[0][0].client_request_id);
  });

  it("editar no manda client_request_id", async () => {
    render(<AddRoadmapTaskDialog audience="startup" open onOpenChange={() => {}} title="Editar" description="d" onSaved={() => {}} task={{ task_id: "t1", title: "Cap table" }} />);
    fireEvent.change(screen.getByDisplayValue("Cap table"), { target: { value: "Cap table 2" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(upsert.fn).toHaveBeenCalled());
    expect(upsert.fn.mock.calls[0][0]).not.toHaveProperty("client_request_id");
  });

  it("Quitar vencimiento manda due_date null y solo aparece al editar con fecha", async () => {
    const { unmount } = render(<AddRoadmapTaskDialog audience="startup" open onOpenChange={() => {}} title="t" description="d" onSaved={() => {}} />);
    expect(screen.queryByRole("button", { name: "Quitar vencimiento" })).not.toBeInTheDocument();
    unmount();
    render(
      <AddRoadmapTaskDialog audience="startup" open onOpenChange={() => {}} title="Editar" description="d" onSaved={() => {}} task={{ task_id: "t1", title: "Cap table", due_date: "2026-12-01" }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Quitar vencimiento" }));
    expect(screen.queryByRole("button", { name: "Quitar vencimiento" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(upsert.fn).toHaveBeenCalled());
    expect(upsert.fn.mock.calls[0][0]).toEqual({ task_id: "t1", title: "Cap table", order_index: 0, due_date: null });
  });

  it("editar manda el id real y no pisa lo que no tocaste", async () => {
    render(
      <AddRoadmapTaskDialog audience="startup"
        open
        onOpenChange={() => {}}
        title="Editar"
        description="d"
        onSaved={() => {}}
        task={{ task_id: "t1", title: "Cap table", due_date: "2026-12-01" }}
      />,
    );
    fireEvent.change(screen.getByDisplayValue("Cap table"), { target: { value: "Cap table 2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(upsert.fn).toHaveBeenCalled());
    expect(upsert.fn.mock.calls[0][0]).toEqual({ task_id: "t1", title: "Cap table 2026", order_index: 0 });
  });
});

describe("AddRoadmapTaskDialog: textos de \"Se completa con\" por audiencia", () => {
  it("startup: ayuda propia y opción de Reporte compartido con su fondo", () => {
    render(<AddRoadmapTaskDialog open onOpenChange={() => {}} title="t" description="d" onSaved={() => {}} audience="startup" />);
    fireEvent.click(screen.getByRole("button", { name: "Más opciones" }));
    expect(screen.getByText("La tarea se marca sola cuando entregas lo que elijas. Si no eliges ninguna opción, la marcas tú como cumplida.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Un Reporte creado y compartido con tu fondo" })).toBeInTheDocument();
  });

  it("fondo: ayuda de la startup y opción de Update que la startup comparta", () => {
    render(<AddRoadmapTaskDialog open onOpenChange={() => {}} title="t" description="d" onSaved={() => {}} companies={companies} audience="fund" />);
    fireEvent.click(screen.getByRole("button", { name: "Más opciones" }));
    expect(screen.getByText("La tarea se marca sola cuando la startup entrega lo que elijas. Si no eliges ninguna opción, la startup la marca como cumplida.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Un Update que la startup te comparta" })).toBeInTheDocument();
    expect(screen.queryByText(/la marcas tú/)).not.toBeInTheDocument();
  });
});
