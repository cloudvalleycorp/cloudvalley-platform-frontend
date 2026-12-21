import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ConfirmationDialog } from "./ConfirmationDialog";

function renderDialog(props: Partial<Parameters<typeof ConfirmationDialog>[0]> = {}) {
  const onConfirm = vi.fn();
  render(
    <ConfirmationDialog
      open
      onOpenChange={() => {}}
      title="Deshacer lo de esta conexión"
      description="Se archivan las entradas que creó esta conexión."
      confirmLabel="Deshacer"
      onConfirm={onConfirm}
      {...props}
    />,
  );
  return { onConfirm };
}

describe("ConfirmationDialog: comportamiento actual (sin children)", () => {
  it("el foco inicial va a Cancelar y hay una sola acción de confirmar", () => {
    renderDialog();
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(screen.getAllByRole("button", { name: "Deshacer" })).toHaveLength(1);
  });

  it("la descripción es el aria-describedby del diálogo", () => {
    renderDialog();
    expect(screen.getByRole("alertdialog")).toHaveAccessibleDescription("Se archivan las entradas que creó esta conexión.");
  });

  it("sin children no agrega un cuerpo entre encabezado y pie", () => {
    renderDialog();
    expect(screen.getByRole("alertdialog").querySelector("[data-confirmation-body]")).toBeNull();
  });

  it("ocupado: botones deshabilitados, rótulo por defecto y sin llamar a onConfirm", () => {
    const { onConfirm } = renderDialog({ busy: true });
    const action = screen.getByRole("button", { name: "Procesando…" });
    expect(action).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(action);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("confirmar llama a onConfirm una vez", () => {
    const { onConfirm } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe("ConfirmationDialog: children y busyLabel (R-13)", () => {
  it("renderiza children fuera de la descripción, sin cambiar el aria-describedby", () => {
    renderDialog({
      children: (
        <label>
          <input type="checkbox" /> Desconectar también esta IA
        </label>
      ),
    });
    const dialog = screen.getByRole("alertdialog");
    const checkbox = screen.getByRole("checkbox", { name: "Desconectar también esta IA" });
    const body = dialog.querySelector("[data-confirmation-body]");
    expect(body).not.toBeNull();
    expect(body).toContainElement(checkbox);
    // La descripción sigue siendo solo el texto: la casilla no entra en aria-describedby.
    expect(dialog).toHaveAccessibleDescription("Se archivan las entradas que creó esta conexión.");
    const describedBy = dialog.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy as string)).not.toContainElement(checkbox);
    // Ningún <p> envuelve contenido de bloque.
    expect(checkbox.closest("p")).toBeNull();
  });

  it("con children el foco inicial sigue en Cancelar, no en la casilla", () => {
    renderDialog({ children: <input type="checkbox" aria-label="Casilla" /> });
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();
  });

  it("el cuerpo queda entre el encabezado y el pie", () => {
    renderDialog({ children: <p>Nota del cuerpo</p> });
    const note = screen.getByText("Nota del cuerpo");
    const title = screen.getByText("Deshacer lo de esta conexión");
    const cancel = screen.getByRole("button", { name: "Cancelar" });
    expect(title.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note.compareDocumentPosition(cancel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("busyLabel nombra el paso en curso mientras está ocupado", () => {
    renderDialog({ busy: true, busyLabel: "Desconectando…" });
    expect(screen.getByRole("button", { name: "Desconectando…" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByRole("button", { name: "Procesando…" })).toBeNull();
  });

  it("busyLabel no se muestra si no está ocupado", () => {
    renderDialog({ busyLabel: "Desconectando…" });
    expect(screen.getByRole("button", { name: "Deshacer" })).toBeEnabled();
    expect(screen.queryByText("Desconectando…")).toBeNull();
  });
});

describe("ConfirmationDialog: revisión de diseño (R-13)", () => {
  it("con children el contenido tiene alto máximo y solo el cuerpo se desplaza, con encabezado alineado a la izquierda", () => {
    renderDialog({ children: <p>Cuerpo largo</p> });
    const dialog = screen.getByRole("alertdialog");
    expect(dialog.className).toContain("max-h-dialog");
    const body = dialog.querySelector("[data-confirmation-body]") as HTMLElement;
    expect(body.className).toContain("overflow-y-auto");
    expect(body.className).toContain("max-h-scroll");
    expect(dialog.querySelector("h2")?.parentElement?.className).toContain("text-left");
  });

  it("ocupado: Escape no cierra el diálogo", () => {
    const onOpenChange = vi.fn();
    renderDialog({ busy: true, onOpenChange });
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("ocupado: el paso en curso se anuncia en una región de estado", () => {
    renderDialog({ busy: true, busyLabel: "Desconectando…" });
    expect(screen.getByRole("status")).toHaveTextContent("Desconectando…");
  });

  it("ocupado: el foco no se pierde (aria-disabled en lugar de disabled) y no se confirma de nuevo", () => {
    const { onConfirm } = renderDialog({ busy: true });
    const cancel = screen.getByRole("button", { name: "Cancelar" });
    expect(cancel).toHaveAttribute("aria-disabled", "true");
    expect(cancel).not.toBeDisabled();
    cancel.focus();
    expect(cancel).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Procesando…" }));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("si el cuerpo desborda se puede enfocar y desplazar con teclado; si no, no", () => {
    const sh = Object.getOwnPropertyDescriptor(Element.prototype, "scrollHeight");
    const ch = Object.getOwnPropertyDescriptor(Element.prototype, "clientHeight");
    Object.defineProperty(Element.prototype, "scrollHeight", { configurable: true, get: () => 500 });
    Object.defineProperty(Element.prototype, "clientHeight", { configurable: true, get: () => 100 });
    try {
      renderDialog({ children: <p>Cuerpo largo</p> });
      const body = screen.getByRole("alertdialog").querySelector("[data-confirmation-body]") as HTMLElement;
      expect(body).toHaveAttribute("tabindex", "0");
      expect(body).toHaveAttribute("role", "region");
      expect(body).toHaveAccessibleName("Detalle");
    } finally {
      if (sh) Object.defineProperty(Element.prototype, "scrollHeight", sh);
      if (ch) Object.defineProperty(Element.prototype, "clientHeight", ch);
    }
  });

  it("sin desborde el cuerpo no entra en el orden de tabulación", () => {
    renderDialog({ children: <p>Corto</p> });
    const body = screen.getByRole("alertdialog").querySelector("[data-confirmation-body]") as HTMLElement;
    expect(body).not.toHaveAttribute("tabindex");
  });

  it("al cerrar, el foco vuelve a quien abrió el diálogo (no cae en body)", () => {
    const opener = document.createElement("button");
    opener.textContent = "Abrir";
    document.body.appendChild(opener);
    opener.focus();
    function Harness() {
      const [open, setOpen] = useState(true);
      return <ConfirmationDialog open={open} onOpenChange={setOpen} title="Titulo" confirmLabel="Si" onConfirm={() => setOpen(false)} />;
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Si" }));
    return waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(opener).toHaveFocus();
    }).finally(() => opener.remove());
  });

  it("el cuerpo desplazable usa el anillo de foco del sistema", () => {
    renderDialog({ children: <p>Cuerpo</p> });
    const body = screen.getByRole("alertdialog").querySelector("[data-confirmation-body]") as HTMLElement;
    expect(body.className).toContain("focus-visible:shadow-focus");
    expect(body.className).toContain("focus-visible:outline-none");
  });
});
