import { describe, expect, it } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { Skeleton } from "@/components/ui/skeleton";
import { Toaster, toast } from "@/components/ui/sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SectionCard } from "@/components/SectionCard";
import { EmptyState } from "@/components/EmptyState";

const STROKE = "var(--icon-stroke)";

describe("Componentes base: auditoría de interfaz", () => {
  it("el esqueleto usa --pill-bg (visible en oscuro) y no surface-sidebar", () => {
    const { container } = render(<Skeleton />);
    const cls = (container.firstChild as HTMLElement).className;
    expect(cls).toContain("bg-pill-bg");
    expect(cls).not.toContain("bg-surface-sidebar");
  });

  it("la zona de avisos se anuncia en español y el aviso usa la fuente de la marca", async () => {
    const { container } = render(<Toaster />);
    act(() => {
      toast("Guardado");
    });
    expect(await screen.findByText("Guardado")).toBeInTheDocument();
    expect(container.querySelector('section[aria-label^="Avisos"]')).not.toBeNull();
    expect(container.querySelector("li[data-sonner-toast]")?.className).toContain("font-sans");
  });

  it("el aviso se puede cerrar: botón con nombre en español y área táctil del sistema", async () => {
    render(<Toaster />);
    act(() => {
      toast("Aviso largo");
    });
    await screen.findByText("Aviso largo");
    const close = screen.getByRole("button", { name: "Cerrar aviso" });
    expect(close).toHaveClass("hit-target");
  });

  it("la X de diálogo y de panel usa el trazo del token", () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>t</DialogTitle>
          <DialogDescription>d</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    expect(screen.getByRole("button", { name: "Cerrar" }).querySelector("svg")?.getAttribute("stroke-width")).toBe(STROKE);
  });

  it("la X del panel lateral usa el trazo del token", () => {
    render(
      <Sheet open>
        <SheetContent>
          <SheetTitle>t</SheetTitle>
          <SheetDescription>d</SheetDescription>
        </SheetContent>
      </Sheet>,
    );
    expect(screen.getByRole("button", { name: "Cerrar" }).querySelector("svg")?.getAttribute("stroke-width")).toBe(STROKE);
  });

  it("el chevron del Select no se aplasta y el valor puede encogerse", () => {
    render(
      <Select>
        <SelectTrigger aria-label="Opción">
          <SelectValue placeholder="Elige" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">A</SelectItem>
        </SelectContent>
      </Select>,
    );
    const trigger = screen.getByRole("combobox");
    const svg = trigger.querySelector("svg");
    expect(svg?.getAttribute("class")).toContain("shrink-0");
    expect(svg?.getAttribute("stroke-width")).toBe(STROKE);
    expect(trigger.className).toContain("[&>span]:min-w-0");
    expect(trigger.className).toContain("[&>span]:text-left");
  });

  it("Cancelar de las confirmaciones es ghost, sin borde ni margen extra (igual que FormDialog)", () => {
    render(
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogTitle>t</AlertDialogTitle>
          <AlertDialogDescription>d</AlertDialogDescription>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
        </AlertDialogContent>
      </AlertDialog>,
    );
    const cls = screen.getByRole("button", { name: "Cancelar" }).className;
    expect(cls).not.toMatch(/(^|\s)border(\s|$)/);
    expect(cls).not.toContain("mt-2");
  });

  it("el ítem de un menú tiene anillo interior de foco por teclado", async () => {
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Abrir menú</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Descargar</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    fireEvent.keyDown(screen.getByText("Abrir menú"), { key: "Enter" });
    const cls = (await screen.findByText("Descargar")).className;
    expect(cls).toContain("focus-visible:ring-2");
    expect(cls).toContain("focus-visible:ring-inset");
  });

  it("SectionCard y EmptyState con borde usan el radio de tarjeta", () => {
    const { container } = render(
      <>
        <SectionCard title="x">y</SectionCard>
        <EmptyState title="Nada" description="d" bordered />
      </>,
    );
    const sec = container.querySelector("section") as HTMLElement;
    expect(sec.className).toContain("rounded-card");
    expect(sec.className).not.toContain("rounded-btn");
    expect(container.querySelector(".border.rounded-card.bg-surface-card")).not.toBeNull();
  });
});
