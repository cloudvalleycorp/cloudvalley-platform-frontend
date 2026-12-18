import { useState } from "react";
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";

// Primer clic perdido tras cerrar un panel: el Sheet se abre por estado (sin SheetTrigger) y Radix dejaba el foco en <body>.
function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir actividad
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetTitle>Actividad</SheetTitle>
          <SheetDescription>Detalle</SheetDescription>
        </SheetContent>
      </Sheet>
    </>
  );
}

describe("Sheet: al cerrar devuelve el foco y libera la página", () => {
  it("el foco vuelve al botón que lo abrió y el body queda sin bloqueo", async () => {
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Abrir actividad" });
    opener.focus();
    fireEvent.click(opener);
    expect(await screen.findByRole("dialog")).toBeTruthy();
    await act(async () => {
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(opener);
    expect(document.body.style.pointerEvents).not.toBe("none");
    expect(document.body.hasAttribute("data-scroll-locked")).toBe(false);
    expect(opener.closest("[aria-hidden='true']")).toBeNull();
  });
});
