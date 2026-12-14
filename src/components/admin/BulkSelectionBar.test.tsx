import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { BulkSelectionBar } from "@/components/admin/BulkSelectionBar";

describe("BulkSelectionBar", () => {
  it("va fija abajo, corrida por el ancho del menú en escritorio, con espacio final y sin ser sticky", () => {
    render(<BulkSelectionBar label="2 seleccionadas"><button type="button">Eliminar</button></BulkSelectionBar>);
    const anchor = screen.getByTestId("bulk-bar-anchor");
    expect(anchor.className).toContain("fixed");
    expect(anchor.className).toContain("bottom-4");
    expect(anchor.className).toMatch(/anchor/); // left y right salen de BulkSelectionBar.module.css (menú y Asistente)
    expect(anchor.className).not.toContain("sticky");
    expect(screen.getByTestId("bulk-bar-spacer")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("region", { name: "Acciones sobre la selección" })).toHaveTextContent("2 seleccionadas");
  });
});
