import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExportContactsDialog } from "@/components/admin/ExportContactsDialog";

const download = vi.fn();
vi.mock("@/lib/contactsExport", async () => {
  const actual = await vi.importActual<typeof import("@/lib/contactsExport")>("@/lib/contactsExport");
  return { ...actual, downloadCsv: (...args: unknown[]) => download(...args) };
});

let bodies: Record<string, unknown>[] = [];
let reply: () => Response;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  bodies = [];
  download.mockReset();
  reply = () => json({ count: 2, filename: "contactos-2026-11-30.csv", csv: "email\r\n" });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return reply();
  });
});

const reason = () => fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Aviso de cambio en los terminos" } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Descargar archivo" }));

describe("ExportContactsDialog", () => {
  it("por defecto exporta solo a quienes aceptaron novedades, con motivo, y descarga", async () => {
    const onClose = vi.fn();
    render(<ExportContactsDialog selectedIds={[]} onClose={onClose} />);
    reason();
    submit();
    await waitFor(() => expect(download).toHaveBeenCalledWith("contactos-2026-11-30.csv", "email\r\n"));
    expect(bodies[0]).toEqual({ action: "export_contacts", only_news: true, role: "all", reason: "Aviso de cambio en los terminos" });
    expect(onClose).toHaveBeenCalled();
  });

  it("sin motivo no pide nada al servidor", () => {
    render(<ExportContactsDialog selectedIds={[]} onClose={() => {}} />);
    submit();
    expect(bodies).toHaveLength(0);
    expect(download).not.toHaveBeenCalled();
  });

  it("con filas seleccionadas manda solo esas personas y lo dice", async () => {
    render(<ExportContactsDialog selectedIds={["u1", "u2"]} onClose={() => {}} />);
    expect(screen.getByText(/las 2 personas seleccionadas/)).toBeInTheDocument();
    reason();
    submit();
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ user_ids: ["u1", "u2"] });
  });

  it("el aviso obligatorio llega a todas las cuentas, lo dice y se pide así al servidor", async () => {
    render(<ExportContactsDialog selectedIds={[]} onClose={() => {}} />);
    expect(screen.getByText(/Solo quienes aceptaron recibir novedades/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Tipo de envío"), { target: { value: "notice" } });
    expect(screen.getByText(/avisos que no son opcionales, sin ninguna promoción/)).toBeInTheDocument();
    reason();
    submit();
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ only_news: false });
  });

  it("si pasó el ingreso reciente pide volver a entrar y no descarga", async () => {
    reply = () => json({ code: "recent_login_required" }, 403);
    render(<ExportContactsDialog selectedIds={[]} onClose={() => {}} />);
    reason();
    submit();
    expect(await screen.findByText(/vuelve a entrar con el enlace de tu correo/)).toBeInTheDocument();
    expect(download).not.toHaveBeenCalled();
  });

  it("si el servidor no entrega archivo, muestra el motivo y no descarga ni cierra", async () => {
    reply = () => json({ code: "no_contacts" }, 404);
    const onClose = vi.fn();
    render(<ExportContactsDialog selectedIds={[]} onClose={onClose} />);
    reason();
    submit();
    expect(await screen.findByText(/Ninguna persona cumple esas condiciones/)).toBeInTheDocument();
    expect(download).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
