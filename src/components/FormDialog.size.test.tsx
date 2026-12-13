import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FormDialog } from "@/components/FormDialog";
import { ReasonDialog } from "@/components/ReasonDialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

// Camino nuevo (con `size`): ADR-0079, primer corte.

const escape = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape", code: "Escape" });
const typeIn = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

function renderSized(props: Partial<React.ComponentProps<typeof FormDialog>> = {}) {
  const onOpenChange = vi.fn();
  const onSubmit = vi.fn();
  render(
    <FormDialog open onOpenChange={onOpenChange} title="Titulo" description="Descripcion" onSubmit={onSubmit} size="regular" {...props}>
      <input aria-label="Campo" />
    </FormDialog>,
  );
  return { onOpenChange, onSubmit };
}

describe("FormDialog con size", () => {
  it.each([
    ["narrow", "sm:max-w-dialog-narrow"],
    ["regular", "sm:max-w-dialog-regular"],
    ["xwide", "sm:max-w-dialog-xwide"],
  ] as const)("size=%s fija el ancho por token y el tope de pantalla", (size, cls) => {
    renderSized({ size });
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain(cls);
    expect(dialog.className).toContain("max-w-viewport");
    expect(dialog.className).toContain("max-h-dialog");
    expect(dialog.className).not.toContain("sm:max-w-surface-md");
  });

  it("separa los botones del pie con gap-3 (áreas táctiles sin pisarse)", () => {
    renderSized();
    const footer = screen.getByRole("button", { name: "Guardar" }).parentElement as HTMLElement;
    expect(footer.className).toContain("gap-3");
    expect(footer.className).not.toContain("sm:space-x-2");
  });

  it("una sola zona de scroll: solo el cuerpo hace scroll, encabezado y pie quedan fuera de él", () => {
    renderSized({ footer: <button type="button">Propio</button> });
    const dialog = screen.getByRole("dialog");
    const scrollers = Array.from(dialog.querySelectorAll("*")).filter((el) => /(^|\s)overflow-y-auto(\s|$)/.test(el.className.toString()));
    expect(scrollers).toHaveLength(1);
    const body = screen.getByLabelText("Campo").parentElement as HTMLElement;
    expect(scrollers[0]).toBe(body);
    expect(body.className).not.toContain("max-h-scroll");
    expect(body.className).toContain("flex-1");
    expect(dialog.querySelector("form")).toBeNull();
    expect(screen.getByRole("button", { name: "Propio" })).toBeInTheDocument();
  });

  it("muestra el error al pie con role=alert, después del cuerpo", () => {
    renderSized({ error: "No se pudo guardar" });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("No se pudo guardar");
    const body = screen.getByLabelText("Campo").parentElement as HTMLElement;
    expect(body.contains(alert)).toBe(false);
    expect(body.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(alert.parentElement).toContainElement(screen.getByRole("button", { name: "Guardar" }));
  });

  it("sin error no hay alerta", () => {
    renderSized();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("Enter no envía y el botón principal sigue siendo onClick", () => {
    const { onSubmit } = renderSized();
    const field = screen.getByLabelText("Campo");
    fireEvent.keyDown(field, { key: "Enter", code: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("Escape y la X cierran; Cancelar cierra", () => {
    const { onOpenChange } = renderSized();
    escape();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    onOpenChange.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    onOpenChange.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("el clic fuera no cierra", () => {
    const { onOpenChange } = renderSized();
    const overlay = document.querySelector("[data-state=open].fixed.inset-0") as HTMLElement;
    expect(overlay).not.toBeNull();
    fireEvent.pointerDown(overlay);
    fireEvent.pointerUp(overlay);
    fireEvent.click(overlay);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("con busy: Escape no cierra, no hay X y Cancelar y Guardar están deshabilitados", () => {
    const { onOpenChange } = renderSized({ busy: true });
    escape();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Cerrar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  });
});

describe("ui/dialog hideClose", () => {
  const wrap = (hideClose?: boolean) =>
    render(
      <Dialog open>
        <DialogContent hideClose={hideClose}>
          <DialogTitle>T</DialogTitle>
          <DialogDescription>D</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
  it("por defecto la X existe y se llama Cerrar", () => {
    wrap();
    expect(screen.getByRole("button", { name: "Cerrar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cerrar" }).className).toContain("hit-target");
  });
  it("con hideClose no hay X", () => {
    wrap(true);
    expect(screen.queryByRole("button", { name: "Cerrar" })).toBeNull();
  });
});

describe("ReasonDialog con size", () => {
  const long = "Motivo de prueba valido";

  it("reenvía size y pone el error del servidor al pie, fuera del cuerpo", async () => {
    const onSubmit = vi.fn().mockResolvedValue("Fallo del servidor");
    render(<ReasonDialog title="Confirmar" submitLabel="Aplicar" onSubmit={onSubmit} onClose={vi.fn()} size="narrow" />);
    expect(screen.getByRole("dialog").className).toContain("sm:max-w-dialog-narrow");
    typeIn(screen.getByLabelText("Motivo"), long);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Fallo del servidor");
    const body = screen.getByLabelText("Motivo").closest(".overflow-y-auto") as HTMLElement;
    expect(body.contains(alert)).toBe(false);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("muestra el error del padre al pie y el del servidor lo reemplaza", async () => {
    const onSubmit = vi.fn().mockResolvedValue("Fallo del servidor");
    render(<ReasonDialog title="Confirmar" submitLabel="Aplicar" onSubmit={onSubmit} onClose={vi.fn()} size="regular" error="Error del padre" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Error del padre");
    typeIn(screen.getByLabelText("Motivo"), long);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Fallo del servidor"));
  });

  it("sin size ignora la prop error (queda como hoy)", () => {
    render(<ReasonDialog title="Confirmar" submitLabel="Aplicar" onSubmit={vi.fn()} onClose={vi.fn()} error="Error del padre" />);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("mientras guarda no hay X y Escape y Cancelar no cierran", async () => {
    let release: (v: string | null) => void = () => {};
    const onSubmit = vi.fn().mockReturnValue(new Promise<string | null>((r) => (release = r)));
    const onClose = vi.fn();
    render(<ReasonDialog title="Confirmar" submitLabel="Aplicar" busyLabel="Aplicando…" onSubmit={onSubmit} onClose={onClose} size="regular" />);
    typeIn(screen.getByLabelText("Motivo"), long);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    await screen.findByRole("button", { name: "Aplicando…" });
    escape();
    expect(screen.queryByRole("button", { name: "Cerrar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => release(null));
    await waitFor(() => expect(screen.getByRole("button", { name: "Cerrar" })).toBeInTheDocument());
  });

  it("submitDisabled deshabilita solo el botón principal: la X, Cancelar y Escape siguen cerrando", () => {
    const { onOpenChange, onSubmit } = renderSized({ submitDisabled: true });
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Cerrar" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(onSubmit).not.toHaveBeenCalled();
    escape();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("busy oculta la X y bloquea Escape y Cancelar", () => {
    const { onOpenChange } = renderSized({ busy: true });
    expect(screen.queryByRole("button", { name: "Cerrar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    escape();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
