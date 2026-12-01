import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ShareModeField } from "@/components/reporting/ShareModeField";

describe("ShareModeField", () => {
  it("muestra las dos opciones con su ayuda y marca la elegida", () => {
    render(<ShareModeField value="live" onChange={() => {}} />);
    expect(screen.getByRole("radio", { name: /Con datos actualizados/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Como lo enviaste/ })).not.toBeChecked();
    expect(screen.getByText("El fondo ve tus números más recientes. Si cargas o corriges un dato, lo ve corregido.")).toBeInTheDocument();
    expect(screen.getByText("El fondo ve los números tal cual estaban al enviar. Para mostrar un cambio, envías una versión nueva.")).toBeInTheDocument();
  });

  it("cambia el modo con un clic", () => {
    const onChange = vi.fn();
    render(<ShareModeField value="live" onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: /Como lo enviaste/ }));
    expect(onChange).toHaveBeenCalledWith("fixed");
  });

  it("sin valor elegido no marca ninguna opción", () => {
    render(<ShareModeField value={null} onChange={() => {}} />);
    expect(screen.getByRole("radio", { name: /Con datos actualizados/ })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: /Como lo enviaste/ })).not.toBeChecked();
  });

  it("deshabilitado no dispara cambios", () => {
    render(<ShareModeField value="live" onChange={() => {}} disabled />);
    expect(screen.getByRole("radio", { name: /Como lo enviaste/ })).toBeDisabled();
  });

  it("en solo lectura muestra el modo sin poder cambiarlo", () => {
    const onChange = vi.fn();
    render(<ShareModeField value="fixed" onChange={onChange} readOnly />);
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.getByText("Como lo enviaste")).toBeInTheDocument();
    expect(screen.queryByText("Con datos actualizados")).not.toBeInTheDocument();
  });

  it("nunca usa los nombres internos en el texto visible", () => {
    const { container } = render(<ShareModeField value="live" onChange={() => {}} />);
    expect(container.textContent).not.toMatch(/snapshot|live|fixed|congelad/i);
  });
});
