import { useState } from "react";
import { describe, it, expect } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FormDialog } from "@/components/FormDialog";
import { ConfirmationDialog } from "@/components/ConfirmationDialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

// P1 del design-reviewer: los diálogos se abren por estado (sin DialogTrigger), Radix no tenía a quién devolver el foco
// y al cerrar caía en <body> (32 de 32 casos).
function FormHost({ size }: { size?: "narrow" | "regular" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Abrir</button>
      <FormDialog open={open} onOpenChange={setOpen} title="Título" size={size} description="d">
        <input aria-label="campo" />
      </FormDialog>
    </>
  );
}
function ConfirmHost() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Abrir</button>
      <ConfirmationDialog open={open} onOpenChange={setOpen} title="¿Seguro?" onConfirm={() => setOpen(false)} />
    </>
  );
}

const openFrom = async (btn: HTMLElement, role = "dialog") => {
  btn.focus();
  fireEvent.click(btn);
  await screen.findByRole(role);
};
const expectBack = async (btn: HTMLElement) => {
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(document.activeElement).toBe(btn);
};

describe.each([
  ["FormDialog sin size", undefined],
  ["FormDialog con size", "regular" as const],
])("%s: el foco vuelve al botón que lo abrió", (_n, size) => {
  it("al cerrar con Escape", async () => {
    render(<FormHost size={size} />);
    const btn = screen.getByText("Abrir");
    await openFrom(btn);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await expectBack(btn);
  });
  it("al cerrar con la X", async () => {
    render(<FormHost size={size} />);
    const btn = screen.getByText("Abrir");
    await openFrom(btn);
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    await expectBack(btn);
  });
  it("al cerrar con Cancelar", async () => {
    render(<FormHost size={size} />);
    const btn = screen.getByText("Abrir");
    await openFrom(btn);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await expectBack(btn);
  });
});

describe("ConfirmationDialog: el foco vuelve al botón que lo abrió", () => {
  it("con Escape y con Cancelar", async () => {
    render(<ConfirmHost />);
    const btn = screen.getByText("Abrir");
    await openFrom(btn, "alertdialog");
    await act(async () => { fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" }); });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(document.activeElement).toBe(btn);
    await openFrom(btn, "alertdialog");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(document.activeElement).toBe(btn);
  });
});

describe("Diálogo abierto desde un ítem de menú", () => {
  it("si el ítem ya no existe, el foco vuelve al botón del menú", async () => {
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <DropdownMenu>
            <DropdownMenuTrigger>Acciones</DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={() => setOpen(true)}>Editar</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <FormDialog open={open} onOpenChange={setOpen} title="Editar" size="regular">
            <input aria-label="campo" />
          </FormDialog>
        </>
      );
    }
    render(<Host />);
    const trigger = screen.getByText("Acciones");
    fireEvent.keyDown(trigger, { key: "Enter" });
    const item = await screen.findByText("Editar");
    item.focus();
    fireEvent.keyDown(item, { key: "Enter" });
    await screen.findByRole("dialog");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });
});

// React enfoca el campo con autoFocus antes de que Radix monte su FocusScope, así que onOpenAutoFocus no llega a dispararse.
describe.each([
  ["FormDialog sin size", undefined],
  ["FormDialog con size", "regular" as const],
])("%s con un campo autoFocus: el foco vuelve al botón que lo abrió", (_n, size) => {
  it("al cerrar con Escape, y también la segunda vez desde otro botón", async () => {
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Abrir</button>
          <button onClick={() => setOpen(true)}>Otro</button>
          <FormDialog open={open} onOpenChange={setOpen} title="Título" size={size} description="d">
            <input aria-label="campo" autoFocus />
          </FormDialog>
        </>
      );
    }
    render(<Host />);
    for (const name of ["Abrir", "Otro"]) {
      const btn = screen.getByText(name);
      await openFrom(btn);
      expect(document.activeElement).toBe(screen.getByLabelText("campo"));
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
      await expectBack(btn);
    }
  });
});
