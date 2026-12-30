import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LoadError } from "@/components/LoadError";

describe("LoadError", () => {
  it("Reintentar es outline (nunca primary, no compite con la acción de la pantalla), con área táctil y llama a onRetry", () => {
    const onRetry = vi.fn();
    render(<LoadError what="los reportes" onRetry={onRetry} />);
    const btn = screen.getByRole("button", { name: "Reintentar" });
    expect(btn.className).toContain("hit-target");
    expect(btn.className).toContain("border-border-control");
    expect(btn.className).not.toContain("bg-btn-primary-bg");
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
  it("AUD-586: en 403 no ofrece Reintentar (no resuelve el permiso) y deja la pista; con otros status sí", () => {
    const { rerender } = render(<LoadError what="x" status={403} onRetry={() => {}} />);
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("pide acceso al dueño de la startup");
    for (const status of [500, 429, null, undefined]) {
      rerender(<LoadError what="x" status={status} onRetry={() => {}} />);
      expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    }
  });
});
