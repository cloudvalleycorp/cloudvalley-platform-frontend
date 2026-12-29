import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CountBadge } from "./CountBadge";

describe("CountBadge (insignia de pendientes)", () => {
  it("muestra la cifra y el lector oye el conteo completo", () => {
    render(<CountBadge count={3} label="3 por confirmar" />);
    expect(screen.getByText("3")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("3 por confirmar")).toHaveClass("sr-only");
  });

  it("por encima del tope muestra 9+ y el lector oye el conteo real", () => {
    render(<CountBadge count={12} label="12 por confirmar" />);
    expect(screen.getByText("9+")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("12 por confirmar")).toBeInTheDocument();
    expect(screen.queryByText("12")).toBeNull();
  });

  it("en la esquina, solo con tope (9+) lleva la clase ancha que le da aire al signo", () => {
    const { container, rerender } = render(<CountBadge count={3} label="3 por confirmar" placement="corner" />);
    expect(container.firstElementChild?.className).not.toMatch(/wide/);
    rerender(<CountBadge count={12} label="12 por confirmar" placement="corner" />);
    expect(container.firstElementChild?.className).toMatch(/wide/);
  });

  it("respeta un tope propio", () => {
    render(<CountBadge count={120} label="120 por confirmar" max={99} />);
    expect(screen.getByText("99+")).toBeInTheDocument();
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("con %s no renderiza nada", (n) => {
    const { container } = render(<CountBadge count={n} label="x" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("dentro de un botón sin aria-label suma el conteo a su nombre", () => {
    render(
      <button type="button">
        Cuenta <CountBadge count={2} label="2 por confirmar" placement="corner" />
      </button>,
    );
    expect(screen.getByRole("button", { name: "Cuenta 2 por confirmar" })).toBeInTheDocument();
  });
});
