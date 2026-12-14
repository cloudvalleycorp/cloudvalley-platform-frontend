import { describe, it, expect } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

// INV-09: con el menú abierto el body no debe quedar bloqueado (pointer-events: none); si lo está, el primer clic
// fuera del menú solo lo cierra y el botón al que se apuntaba no se activa.
function open(props: { modal?: boolean } = {}) {
  render(
    <DropdownMenu {...props}>
      <DropdownMenuTrigger>Abrir menú</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>Descargar</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>,
  );
  fireEvent.keyDown(screen.getByText("Abrir menú"), { key: "Enter" });
}

describe("DropdownMenu (INV-09)", () => {
  it("por defecto no bloquea el resto de la página mientras está abierto", async () => {
    open();
    expect(await screen.findByText("Descargar")).toBeInTheDocument();
    expect(document.body.style.pointerEvents).not.toBe("none");
  });

  it("con modal explícito sí la bloquea (el comportamiento sigue disponible)", async () => {
    open({ modal: true });
    expect(await screen.findByText("Descargar")).toBeInTheDocument();
    expect(document.body.style.pointerEvents).toBe("none");
  });
});

// jsdom no trae PointerEvent: se arma con MouseEvent para conservar `button`, que Radix lee al abrir con el puntero.
const press = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 })); });

describe("DropdownMenu: cambiar de menú (INV-09, residuo)", () => {
  it("con un menú abierto, el primer clic en otro disparador cierra el primero y abre el segundo", async () => {
    render(
      <div>
        <DropdownMenu>
          <DropdownMenuTrigger>Menú A</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>Opción A</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger>Menú B</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>Opción B</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>,
    );
    const a = screen.getByText("Menú A");
    press(a);
    expect(await screen.findByText("Opción A")).toBeInTheDocument();
    press(screen.getByText("Menú B"));
    expect(await screen.findByText("Opción B")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Opción A")).toBeNull());
  });
});

// Un ítem que abre un diálogo: al aparecer el diálogo bajo el puntero, el menú (ya cerrándose) recibía pointerleave,
// se enfocaba a sí mismo y, al desmontarse, dejaba el foco en <body> en vez del campo del diálogo.
describe("DropdownMenu: un menú que se está cerrando no roba el foco", () => {
  it("el pointerleave de un ítem con el menú cerrado no mueve el foco", () => {
    render(
      <>
        <input aria-label="campo" />
        <DropdownMenu open>
          <DropdownMenuTrigger>Acciones</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>Editar</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </>,
    );
    const input = screen.getByLabelText("campo");
    // jsdom no tiene animación de salida: se marca el menú como cerrándose, que es cuando ocurre en el navegador.
    screen.getByRole("menu", { hidden: true }).setAttribute("data-state", "closed");
    act(() => input.focus());
    const leave = new MouseEvent("pointerout", { bubbles: true, relatedTarget: document.body });
    Object.defineProperty(leave, "pointerType", { value: "mouse" });
    act(() => { screen.getByText("Editar").dispatchEvent(leave); });
    expect(document.activeElement).toBe(input);
  });
});

describe("DropdownMenu: área táctil", () => {
  it("cada ítem lleva menu-item-touch: en pointer coarse (touch.css) mide al menos el área táctil, sin solaparse", async () => {
    open();
    expect((await screen.findByRole("menuitem", { name: "Descargar" })).className).toContain("menu-item-touch");
  });
});
