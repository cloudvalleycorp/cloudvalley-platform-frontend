import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AssistantNoOrganizationPanel } from "./AssistantNoOrganizationPanel";

const renderIt = (open: boolean, onOpenChange = vi.fn()) => {
  render(
    <MemoryRouter>
      <AssistantNoOrganizationPanel open={open} onOpenChange={onOpenChange} role="user" />
    </MemoryRouter>,
  );
  return onOpenChange;
};

describe("AssistantNoOrganizationPanel", () => {
  it("Escape cierra el panel abierto", () => {
    const onOpenChange = renderIt(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("Escape ya atendido por un diálogo o menú encima (defaultPrevented) no cierra el panel", () => {
    const onOpenChange = renderIt(true);
    const ev = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    ev.preventDefault();
    document.dispatchEvent(ev);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("con el panel cerrado Escape no hace nada", () => {
    const onOpenChange = renderIt(false);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("los íconos toman su tamaño del token --icon-sm (clase del sistema), sin size suelto", () => {
    renderIt(true);
    const panel = document.getElementById("assistant-panel") ?? screen.getByLabelText("Asistente", { selector: "aside" });
    const svgs = panel.querySelectorAll("svg");
    expect(svgs.length).toBeGreaterThanOrEqual(2);
    svgs.forEach((svg) => {
      expect(svg.getAttribute("class")).toMatch(/icon/);
      expect(svg.getAttribute("width")).not.toBe("14");
    });
  });
});
