import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ConnectionCohort } from "@/components/connections/ConnectionCohort";
import type { Connection } from "@/lib/connections";
import type { FundCohort } from "@/lib/fundCohorts";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const connection = {
  connection_id: "cx1",
  counterpart_id: "co1",
  counterpart_name: "Startup de prueba",
  fund_cohort: null,
} as unknown as Connection;

const cohorts = [{ id: "k1", name: "Batch 1", archived: false }] as unknown as FundCohort[];

function renderCohort(inTable: boolean) {
  return render(
    <ConnectionCohort connection={connection} isFundSide isOwner fundCohorts={cohorts} onChanged={vi.fn()} onManage={vi.fn()} inTable={inTable} />,
  );
}

describe("ConnectionCohort en la tabla de Conexiones", () => {
  it("el campo en la tabla está anclado a su celda: la etiqueta solo para lector de pantalla no escapa del contenedor con scroll", () => {
    const { container } = renderCohort(true);
    const campo = container.querySelector(".w-field-md");
    expect(campo).not.toBeNull();
    // Sin `relative`, la etiqueta sr-only (position absolute) toma como referencia la raíz del documento y desborda 5 px a 390 px.
    expect(campo).toHaveClass("relative");
    expect(screen.getByRole("combobox", { name: "Batch de Startup de prueba" })).toBeInTheDocument();
  });

  it("fuera de la tabla no cambia nada: el campo no lleva la clase de ancho ni la de ancla", () => {
    const { container } = renderCohort(false);
    expect(container.querySelector(".w-field-md")).toBeNull();
  });
});
