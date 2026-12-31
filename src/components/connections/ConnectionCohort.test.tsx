import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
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

describe("ConnectionCohort sin batches creados", () => {
  const renderEmpty = (props: { isFundSide: boolean; isOwner: boolean; inTable?: boolean }, onManage = vi.fn()) => {
    render(<ConnectionCohort connection={connection} fundCohorts={[]} onChanged={vi.fn()} onManage={onManage} {...props} />);
    return onManage;
  };

  it("el dueño del fondo puede crear uno desde la misma fila", () => {
    const onManage = renderEmpty({ isFundSide: true, isOwner: true, inTable: true });
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("Sin asignar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Crear batch" }));
    expect(onManage).toHaveBeenCalledTimes(1);
  });

  it("el miembro del fondo y la startup siguen en solo lectura", () => {
    renderEmpty({ isFundSide: true, isOwner: false, inTable: true });
    renderEmpty({ isFundSide: false, isOwner: true });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});
