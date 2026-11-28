import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DataRequestList, dataRequestMailto, dataRequestsFor } from "@/components/legal/DataRequests";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const labels = (who: Parameters<typeof dataRequestsFor>[0]) => dataRequestsFor(who).map((r) => r.label);

beforeEach(() => {
  vi.clearAllMocks();
  auth.v = { role: "user", company_id: "c1", fund_id: null, is_owner: true, email: "ana@acme.test", company_name: "Acme" };
});

describe("Tus datos (D124)", () => {
  it("opciones por rol: admin solo la copia; la organización solo para su dueño", () => {
    expect(labels({ role: "admin" })).toEqual(["Pedir una copia de mis datos"]);
    expect(labels({ role: "user", company_id: "c1", is_owner: false })).toEqual(["Eliminar mi cuenta", "Pedir una copia de mis datos"]);
    expect(labels({ role: "user", company_id: "c1", is_owner: true })).toEqual(["Eliminar mi cuenta", "Eliminar la startup", "Pedir una copia de mis datos"]);
    expect(labels({ role: "investor", fund_id: "f1", is_owner: true })).toEqual(["Eliminar mi cuenta", "Eliminar el fondo", "Pedir una copia de mis datos"]);
    expect(labels({ role: "user", company_id: null, is_owner: true })).toEqual(["Eliminar mi cuenta", "Pedir una copia de mis datos"]);
  });

  it("explica qué pasa y el plazo antes de abrir el correo, sin datos de la persona", () => {
    render(<DataRequestList />);
    fireEvent.click(screen.getByRole("button", { name: "Eliminar mi cuenta" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Se borran tu perfil, tu correo, tu foto, tus conversaciones con el Asistente y tu conexión con Google.");
    expect(dialog).toHaveTextContent("Persona eliminada");
    expect(dialog).toHaveTextContent("Se ejecuta en 5 días hábiles desde que confirmemos tu identidad.");
    const href = decodeURIComponent(screen.getByRole("link", { name: "Abrir correo" }).getAttribute("href")!);
    expect(href).toMatch(/^mailto:team@cloudvalley\.vc\?subject=Pedido de datos: Eliminar mi cuenta&body=/);
    expect(href).toContain("Tipo de pedido: Eliminar mi cuenta");
    expect(href).not.toMatch(/ana@|Acme|c1/);
  });

  it("eliminar la startup dice los 30 días y la dirección se puede copiar", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<DataRequestList />);
    fireEvent.click(screen.getByRole("button", { name: "Eliminar la startup" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("La startup se desactiva y sus datos se borran a los 30 días.");
    fireEvent.click(screen.getByRole("button", { name: "Copiar dirección" }));
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith("team@cloudvalley.vc"));
    expect(dataRequestMailto("x")).toContain("mailto:team@cloudvalley.vc");
  });
});
