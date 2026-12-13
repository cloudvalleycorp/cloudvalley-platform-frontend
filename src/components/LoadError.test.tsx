import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LoadError } from "@/components/LoadError";

describe("LoadError", () => {
  it("el botón Reintentar mide al menos 44 px (min-h-control-touch) y llama a onRetry", () => {
    const onRetry = vi.fn();
    render(<LoadError what="los reportes" onRetry={onRetry} />);
    const btn = screen.getByRole("button", { name: "Reintentar" });
    expect(btn.className).toContain("min-h-control-touch");
    fireEvent.click(btn);
    expect(onRetry).toHaveBeenCalled();
  });
  it("en 429 explica que hay demasiadas consultas y no el texto genérico", () => {
    render(<LoadError what="x" status={429} onRetry={() => {}} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Hay demasiadas consultas seguidas. Espera un momento y reintenta.");
    expect(screen.getByRole("alert")).not.toHaveTextContent("problema de conexión");
  });
  it("en 403 usa el cierre según quién mira", () => {
    const { rerender } = render(<LoadError what="x" status={403} onRetry={() => {}} />);
    expect(screen.getByRole("alert")).toHaveTextContent("al dueño de la startup");
    rerender(<LoadError what="x" status={403} forbiddenHint="Pídele acceso a la startup." onRetry={() => {}} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Pídele acceso a la startup.");
    expect(screen.getByRole("alert")).not.toHaveTextContent("dueño");
  });
});
