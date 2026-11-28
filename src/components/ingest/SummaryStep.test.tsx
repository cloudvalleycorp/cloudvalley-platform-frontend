import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SummaryStep } from "@/components/ingest/SummaryStep";
import type { ConfirmWorkbookResponse } from "@/lib/workbookAnalysis";

const result = (over: Partial<ConfirmWorkbookResponse> = {}): ConfirmWorkbookResponse => ({
  status: "dry_run",
  summary: { records: { created: 3, updated: 1, unchanged: 0, total: 4 } },
  ...over,
});

describe("SummaryStep", () => {
  it("muestra los contadores reales y anuncia un resumen corto para lectores de pantalla", () => {
    render(<SummaryStep result={result()} nameOf={(id) => id} busy={false} onSave={vi.fn()} />);
    expect(screen.getByText("Valores nuevos")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Resumen listo: 3 valores nuevos y 1 que cambia.");
  });

  it("un resumen sintético (tras un 409) no muestra contadores en cero inventados y no deja guardar", () => {
    const onResolve = vi.fn();
    render(
      <SummaryStep
        result={result({ synthetic: true, partial_overwrites: [{ finding_id: "f1", period: "2026-06", metric_id: "m", previous: 350, new: 999 }] })}
        nameOf={(id) => id}
        busy={false}
        onSave={vi.fn()}
        onResolvePartial={onResolve}
      />
    );
    expect(screen.queryByText("Valores nuevos")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText(/no se guarda nada/)).toBeNull();
    expect((screen.getByRole("button", { name: /^Guardar/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Reemplazar con la planilla" }));
    expect(onResolve).toHaveBeenCalledWith("replace");
  });

  it("el texto de ayuda coincide con el botón real", () => {
    render(<SummaryStep result={result()} nameOf={(id) => id} busy={false} onSave={vi.fn()} />);
    expect(screen.getByText(/guarda la planilla/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Guardar planilla" })).toBeTruthy();
  });

  it("con el foco pedido, lleva el foco al título al aparecer y avisa", () => {
    const onFocused = vi.fn();
    render(<SummaryStep result={result()} nameOf={(id) => id} busy={false} onSave={vi.fn()} focusOnMount onFocused={onFocused} />);
    expect(document.activeElement?.textContent).toBe("Esto se va a guardar");
    expect(onFocused).toHaveBeenCalledTimes(1);
  });
});
