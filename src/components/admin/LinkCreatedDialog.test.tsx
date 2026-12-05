import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LinkCreatedDialog } from "@/components/admin/AdminSignupLinks";

describe("LinkCreatedDialog (UX-06)", () => {
  it("con la URL visible, Escape no cierra el diálogo y Cerrar sí", () => {
    const onClose = vi.fn();
    render(<LinkCreatedDialog url="https://platform.cloudvalley.vc/r#x" sent={null} onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("tiene un solo botón Cerrar (pie) y uno Cerrar diálogo (X), sin nombres repetidos", () => {
    render(<LinkCreatedDialog url="https://platform.cloudvalley.vc/r#x" sent={null} onClose={() => {}} />);
    expect(screen.getAllByRole("button", { name: "Cerrar" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Cerrar diálogo" })).toHaveLength(1);
  });

  it("sin URL (envío por correo) Escape cierra", () => {
    const onClose = vi.fn();
    render(<LinkCreatedDialog url={null} sent onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
