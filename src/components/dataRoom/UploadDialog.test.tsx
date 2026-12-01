import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { UploadDialog } from "@/components/dataRoom/UploadDialog";

const setup = (isOwner: boolean) => {
  const onSubmit = vi.fn();
  render(<UploadDialog open onOpenChange={() => {}} folderLabel="Raíz" tasks={[]} isOwner={isOwner} onSubmit={onSubmit} />);
  return { onSubmit };
};
const pick = (file: File) => fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });

describe("UploadDialog: validación antes de subir (M19)", () => {
  it("un tipo no permitido muestra el motivo y no envía", () => {
    const { onSubmit } = setup(true);
    fireEvent.change(screen.getByPlaceholderText("Nombre del documento"), { target: { value: "Doc" } });
    pick(new File(["x"], "virus.exe"));
    expect(screen.getByRole("alert")).toHaveTextContent("Ese tipo de archivo no se puede subir.");
    fireEvent.click(screen.getByRole("button", { name: "Guardar documento" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("más de 25 MB muestra el motivo", () => {
    setup(true);
    const big = new File(["x"], "grande.pdf");
    Object.defineProperty(big, "size", { value: 25 * 1024 * 1024 + 1 });
    pick(big);
    expect(screen.getByRole("alert")).toHaveTextContent("El archivo pesa más de 25 MB.");
  });

  it("un archivo válido se envía", () => {
    const { onSubmit } = setup(true);
    fireEvent.change(screen.getByPlaceholderText("Nombre del documento"), { target: { value: "Doc" } });
    pick(new File(["x"], "ok.pdf"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar documento" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "Doc", isPublic: true }));
  });

  it("un miembro no elige privacidad y sube privado (is_public false)", () => {
    const { onSubmit } = setup(false);
    expect(screen.queryByText("Privacidad")).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Nombre del documento"), { target: { value: "Doc" } });
    pick(new File(["x"], "ok.pdf"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar documento" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ isPublic: false }));
  });
});
