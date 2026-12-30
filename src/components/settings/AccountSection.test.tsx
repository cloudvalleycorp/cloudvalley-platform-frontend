import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AccountSection } from "@/components/settings/AccountSection";

const auth = vi.hoisted(() => ({ role: "user", email: "Ana@Ejemplo.test", is_owner: true, company_id: "c1", fund_id: null, company_name: "Acme SA", fund_name: null, signOut: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
afterEach(() => vi.restoreAllMocks());

function openAccount() {
  render(<AccountSection kind="account" />);
  fireEvent.click(screen.getByRole("button", { name: "Eliminar mi cuenta" }));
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
    render(<AccountSection kind="organization" />);
    fireEvent.click(screen.getByRole("button", { name: "Eliminar la startup" }));
    const input = screen.getByLabelText(/Para confirmar, escribe/);
    fireEvent.change(input, { target: { value: "acme sa" } });
    expect(confirmBtn()).toBeDisabled();
    fireEvent.change(input, { target: { value: "Acme SA" } });
    expect(confirmBtn()).toBeEnabled();
  });

  it("FND-11: 'Tu cuenta' no ofrece eliminar la startup y la zona de peligro no ofrece eliminar la cuenta", () => {
    const account = render(<AccountSection kind="account" />);
    expect(screen.queryByRole("button", { name: "Eliminar la startup" })).not.toBeInTheDocument();
    account.unmount();
    render(<AccountSection kind="organization" />);
    expect(screen.getByRole("heading", { name: "Zona de peligro" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Eliminar mi cuenta" })).not.toBeInTheDocument();
  });

  it("FND-11: tras el 2xx avisa hacia arriba con la fecha de borrado; antes no", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ purge_at: "2027-01-12T12:00:00Z" }), { status: 200 }));
    const onDeleted = vi.fn();
    render(<AccountSection kind="organization" onOrganizationDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: "Eliminar la startup" }));
    fireEvent.change(screen.getByLabelText(/Para confirmar, escribe/), { target: { value: "Acme SA" } });
    expect(onDeleted).not.toHaveBeenCalled();
    fireEvent.click(confirmBtn());
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith({ kind: "startup", date: "12 de enero de 2027" }));
  });
});

describe("AccountSection: consecuencias y fallos (AUD-291, AUD-557)", () => {
  it("AUD-291: sin nombre legible de la organización explica por qué no se puede confirmar", () => {
    const prev = auth.company_name;
    auth.company_name = "  ";
    render(<AccountSection kind="organization" />);
    fireEvent.click(screen.getByRole("button", { name: "Eliminar la startup" }));
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos leer el nombre de la startup");
    auth.company_name = prev;
  });

  it("AUD-557: si cerrar la sesión falla tras eliminar la cuenta, el diálogo no queda bloqueado", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    auth.signOut.mockRejectedValueOnce(new Error("sin red"));
    const input = openAccount();
    fireEvent.change(input, { target: { value: "Ana@Ejemplo.test" } });
    fireEvent.click(confirmBtn());
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancelar" })).toBeEnabled());
    expect(screen.getByRole("alert")).toHaveTextContent("Tu cuenta ya se eliminó. No pudimos cerrar la sesión en este dispositivo");
    expect(screen.getByRole("button", { name: "Ir al inicio" })).toBeInTheDocument();
    // La cuenta ya no existe: no se puede repetir el borrado desde el mismo diálogo.
    expect(confirmBtn()).toBeDisabled();
    expect(input).toBeDisabled();
  });
});
