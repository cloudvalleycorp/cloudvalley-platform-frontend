import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SimpleSourceList } from "./SimpleSourceList";
import { blankAggregationNode } from "@/lib/querySpec";
import { sourceSettingsPath } from "@/lib/metrics";

// Interruptor apagado (valor real): la fuente de planilla se muestra, no se edita ni enlaza.
const leaf = { ...blankAggregationNode(), field_key: "ventas" };

describe("fuentes de planilla con las planillas ocultas", () => {
  it("no hay enlace a la pantalla de planillas", () => {
    expect(sourceSettingsPath("sheet", "k1")).toBeNull();
  });

  it("la fuente se lee en solo lectura, sin selectores, aunque el campo no se haya podido cargar (miembro)", () => {
    const onChange = vi.fn();
    render(<SimpleSourceList leaves={[leaf]} onChange={onChange} rawFields={[]} onSwitchToAdvanced={() => {}} />);
    expect(screen.getByText("Suma de un dato de planilla")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Quitar esta fuente|Agregar/ })).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
