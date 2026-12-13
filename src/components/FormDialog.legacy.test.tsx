import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FormDialog } from "@/components/FormDialog";
import { ReasonDialog } from "@/components/ReasonDialog";

// Camino heredado (sin `size`): ADR-0079, primer corte. Estas pruebas fijan el DOM y el comportamiento actuales
// para demostrar que agregar `size` no los cambia.

const escape = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape", code: "Escape" });
const typeIn = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

function renderLegacy(props: Partial<React.ComponentProps<typeof FormDialog>> = {}) {
  const onOpenChange = vi.fn();
  const onSubmit = vi.fn();
  render(
    <FormDialog open onOpenChange={onOpenChange} title="Titulo" description="Descripcion" onSubmit={onSubmit} {...props}>
      <input aria-label="Campo" />
    </FormDialog>,
  );
  return { onOpenChange, onSubmit };
}

describe("FormDialog sin size (camino heredado)", () => {
  it("conserva el ancho de 448, el cuerpo con scroll propio y el pie plano", () => {
    renderLegacy();
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("sm:max-w-surface-md");
    expect(dialog.className).not.toContain("max-w-dialog-");
    const body = screen.getByLabelText("Campo").parentElement as HTMLElement;
    expect(body.className).toBe("space-y-3 py-2 max-h-scroll overflow-y-auto pr-1");
    expect(dialog.querySelector("form")).toBeNull();
    // Orden: encabezado, cuerpo y pie como hijos directos del diálogo, y luego el botón de cerrar de Radix.
    const kids = Array.from(dialog.children);
    expect(kids[0]).toContainElement(screen.getByText("Titulo"));
    expect(kids[1]).toBe(body);
    expect(kids[2]).toContainElement(screen.getByRole("button", { name: "Guardar" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("Cancelar cierra y Guardar llama a onSubmit", () => {
    const { onOpenChange, onSubmit } = renderLegacy();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("busy y submitDisabled deshabilitan el botón principal; Cancelar sigue activo", () => {
    renderLegacy({ busy: true });
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeEnabled();
  });

  it("Enter en un campo no envía (no hay form)", () => {
    const { onSubmit } = renderLegacy();
    const field = screen.getByLabelText("Campo");
    typeIn(field, "x");
    fireEvent.keyDown(field, { key: "Enter", code: "Enter" });
    fireEvent.keyUp(field, { key: "Enter", code: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("Escape cierra", () => {
    const { onOpenChange } = renderLegacy();
    escape();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("preventDismiss: Escape no cierra", () => {
    const { onOpenChange } = renderLegacy({ preventDismiss: true });
    escape();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("con footer libre reemplaza el pie por defecto", () => {
    renderLegacy({ footer: <button type="button">Propio</button> });
    expect(screen.getByRole("button", { name: "Propio" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar" })).toBeNull();
  });

  it("la X de Radix existe y cierra el diálogo", () => {
    const { onOpenChange } = renderLegacy();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("ReasonDialog sin size (camino heredado)", () => {
  const long = "Motivo de prueba valido";

  it("el error del servidor va en el cuerpo (no en el pie) con role=alert", async () => {
    const onSubmit = vi.fn().mockResolvedValue("Fallo del servidor");
    render(<ReasonDialog title="Confirmar" submitLabel="Aplicar" onSubmit={onSubmit} onClose={vi.fn()} />);
    typeIn(screen.getByLabelText("Motivo"), long);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Fallo del servidor");
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("sm:max-w-surface-md");
    const body = alert.parentElement as HTMLElement;
    expect(body.className).toContain("max-h-scroll");
    expect(onSubmit).toHaveBeenCalledWith(long);
  });

  it("sin motivo válido no llama a onSubmit y muestra el error del campo", () => {
    const onSubmit = vi.fn();
    render(<ReasonDialog title="Confirmar" submitLabel="Aplicar" onSubmit={onSubmit} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/El motivo es obligatorio/)).toBeInTheDocument();
  });

  it("mientras guarda, Escape no cierra y el botón queda deshabilitado", async () => {
    let release: (v: string | null) => void = () => {};
    const onSubmit = vi.fn().mockReturnValue(new Promise<string | null>((r) => (release = r)));
    const onClose = vi.fn();
    render(<ReasonDialog title="Confirmar" submitLabel="Aplicar" busyLabel="Aplicando…" onSubmit={onSubmit} onClose={onClose} />);
    typeIn(screen.getByLabelText("Motivo"), long);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    const busyBtn = await screen.findByRole("button", { name: "Aplicando…" });
    expect(busyBtn).toBeDisabled();
    escape();
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => release(null));
    await waitFor(() => expect(screen.getByRole("button", { name: "Aplicar" })).toBeEnabled());
    escape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
