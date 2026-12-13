import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LinkCreatedDialog } from "@/components/admin/AdminSignupLinks";

describe("LinkCreatedDialog (UX-06)", () => {
  it("con la URL visible, Escape no cierra el diálogo y Cerrar sí", () => {
    const onClose = vi.fn();
    render(<LinkCreatedDialog url="https://platform.cloudvalley.vc/r#x" sent={null} onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "Cerrar" })[0] /* el del pie: la X de Radix también se llama Cerrar y va después */);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("sin URL (envío por correo) Escape cierra", () => {
    const onClose = vi.fn();
    render(<LinkCreatedDialog url={null} sent onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
