import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ReauthPanel } from "./ReauthPanel";

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}
const view = (panel: JSX.Element) =>
  render(
    <MemoryRouter initialEntries={["/settings/memoria"]}>
      <Routes>
        <Route path="*" element={<><Where />{panel}</>} />
      </Routes>
    </MemoryRouter>,
  );

describe("ReauthPanel", () => {
  it("P-01: al aparecer se desplaza a la vista y lleva el foco a su acción principal", () => {
    const scroll = vi.fn();
    const proto = window.HTMLElement.prototype as unknown as { scrollIntoView?: unknown };
    const prev = proto.scrollIntoView;
    proto.scrollIntoView = scroll;
    try {
      view(<ReauthPanel />);
      expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: "nearest" }));
      expect(screen.getByRole("button", { name: "Confirmar que soy yo" })).toHaveFocus();
    } finally {
      proto.scrollIntoView = prev;
    }
  });

  it("P-01: con el enlace a otra pestaña el foco también va al enlace", () => {
    view(<ReauthPanel newTabHint="Se abrirá en otra pestaña." />);
    expect(screen.getByRole("link", { name: "Confirmar que soy yo" })).toHaveFocus();
  });

  it("con newTabHint es un enlace real con target _blank y noopener, sin window.open", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    view(<ReauthPanel newTabHint="Se abrirá en otra pestaña." />);
    const link = screen.getByRole("link", { name: "Confirmar que soy yo" });
    expect(link).toHaveAttribute("href", "/login?reauth=1&next=%2Fsettings%2Fmemoria");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    fireEvent.click(link);
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it("sin newTabHint navega en la misma pestaña como antes", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    view(<ReauthPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar que soy yo" }));
    expect(screen.getByTestId("where").textContent).toBe("/login?reauth=1&next=%2Fsettings%2Fmemoria");
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });
});
