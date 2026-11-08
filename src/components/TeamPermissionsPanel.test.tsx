import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TeamPermissionsPanel } from "./TeamPermissionsPanel";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const fetchMock = vi.fn();
const org = (mp: unknown) => ({ ok: true, status: 200, json: async () => ({ type: "company", member_permissions: mp }) });

describe("TeamPermissionsPanel", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("muestra los dos interruptores como los devuelve el servidor", async () => {
    fetchMock.mockResolvedValue(org({ edit_values: true, publish: false }));
    render(<TeamPermissionsPanel companyId="c1" />);
    const edit = await screen.findByRole("switch", { name: /pueden corregir valores/ });
    const publish = screen.getByRole("switch", { name: /pueden publicar y enviar reportes al fondo/ });
    expect(edit).toBeChecked();
    expect(publish).not.toBeChecked();
  });

  it("guarda con update-member-permissions y confirma", async () => {
    fetchMock.mockResolvedValueOnce(org({ edit_values: false, publish: false }));
    render(<TeamPermissionsPanel companyId="c1" />);
    const publish = await screen.findByRole("switch", { name: /publicar/ });
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ company_id: "c1", member_permissions: { edit_values: false, publish: true }, changed: true }) });
    fireEvent.click(publish);
    expect(publish).toBeChecked(); // optimista
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[1];
    expect(String(url)).toContain("update-member-permissions");
    expect(JSON.parse(init.body)).toEqual({ company_id: "c1", publish: true });
    expect(publish).toBeChecked();
  });

  it("si falla vuelve atrás y avisa con el mensaje claro del 403", async () => {
    fetchMock.mockResolvedValueOnce(org({ edit_values: false, publish: false }));
    render(<TeamPermissionsPanel companyId="c1" />);
    const edit = await screen.findByRole("switch", { name: /corregir/ });
    fetchMock.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({}) });
    fireEvent.click(edit);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Esto lo gestiona quien administra tu startup."));
    await waitFor(() => expect(edit).not.toBeChecked());
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("si no puede leer los permisos no inventa interruptores apagados: ofrece reintentar", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    render(<TeamPermissionsPanel companyId="c1" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar los permisos del equipo");
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    fetchMock.mockResolvedValueOnce(org({ edit_values: false, publish: false }));
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findAllByRole("switch")).toHaveLength(2);
  });
});
