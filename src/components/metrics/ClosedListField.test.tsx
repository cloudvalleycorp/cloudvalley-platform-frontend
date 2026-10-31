import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ClosedListField } from "@/components/metrics/ClosedListField";

const options = [
  { value: "revenue", label: "Revenue" },
  { value: "ops", label: "Operaciones" },
];

describe("ClosedListField", () => {
  it("muestra las opciones existentes y elegir una no abre texto libre", () => {
    const onChange = vi.fn();
    render(<ClosedListField label="Categoría" value="" options={options} onChange={onChange} newPlaceholder="Ej" />);
    fireEvent.change(screen.getByLabelText("Categoría"), { target: { value: "ops" } });
    expect(onChange).toHaveBeenCalledWith("ops");
    expect(screen.queryByLabelText("Categoría: nueva")).toBeNull();
  });

  it("Crear nueva abre el campo de texto y deja el valor vacío hasta escribir", () => {
    const onChange = vi.fn();
    render(<ClosedListField label="Unidad" value="USD" options={[{ value: "USD", label: "USD" }]} onChange={onChange} newPlaceholder="Ej" />);
    fireEvent.change(screen.getByLabelText("Unidad"), { target: { value: "__crear__" } });
    expect(onChange).toHaveBeenCalledWith("");
    expect(screen.getByLabelText("Unidad: nueva")).toBeTruthy();
  });

  it("lo escrito que coincide con una opción existente la elige en vez de duplicarla", () => {
    const onChange = vi.fn();
    render(<ClosedListField label="Categoría" value="" options={options} onChange={onChange} newPlaceholder="Ej" />);
    fireEvent.change(screen.getByLabelText("Categoría"), { target: { value: "__crear__" } });
    fireEvent.change(screen.getByLabelText("Categoría: nueva"), { target: { value: "OPERACIONES" } });
    expect(onChange).toHaveBeenLastCalledWith("ops");
  });

  it("un valor que no está en la lista se muestra como nuevo, sin perderlo", () => {
    render(<ClosedListField label="Unidad" value="meses" options={[{ value: "USD", label: "USD" }]} onChange={() => {}} newPlaceholder="Ej" />);
    expect((screen.getByLabelText("Unidad: nueva") as HTMLInputElement).value).toBe("meses");
  });
});
