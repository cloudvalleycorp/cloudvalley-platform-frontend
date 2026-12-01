import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AccountSection } from "@/components/settings/AccountSection";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ role: "user", email: "Ana@Ejemplo.test", is_owner: true, company_id: "c1", fund_id: null, company_name: "Acme SA", fund_name: null, signOut: vi.fn() }),
}));

function openAccount() {
  render(<AccountSection />);
  fireEvent.click(screen.getAllByRole("button", { name: "Eliminar mi cuenta" })[0]);
  return screen.getByLabelText(/Para confirmar, escribe/);
}
const confirmBtn = () => screen.getByRole("button", { name: "Eliminar" });

describe("Eliminar con texto exacto", () => {
  it("cuenta: deshabilitado con texto incompleto, otra capitalización o espacio extra; habilitado solo con el correo exacto", () => {
    const input = openAccount();
    expect(confirmBtn()).toBeDisabled();
    for (const v of ["Ana@Ejemplo", "ana@ejemplo.test", "Ana@Ejemplo.test "]) {
      fireEvent.change(input, { target: { value: v } });
      expect(confirmBtn()).toBeDisabled();
    }
    fireEvent.change(input, { target: { value: "Ana@Ejemplo.test" } });
    expect(confirmBtn()).toBeEnabled();
  });

  it("organización: pide el nombre exacto", () => {
    render(<AccountSection />);
    fireEvent.click(screen.getByRole("button", { name: "Eliminar la startup" }));
    const input = screen.getByLabelText(/Para confirmar, escribe/);
    fireEvent.change(input, { target: { value: "acme sa" } });
    expect(confirmBtn()).toBeDisabled();
    fireEvent.change(input, { target: { value: "Acme SA" } });
    expect(confirmBtn()).toBeEnabled();
  });
});
