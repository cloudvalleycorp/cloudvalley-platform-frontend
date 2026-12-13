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

describe("UploadDialog: ayuda de la tarea", () => {
  const base = "Si eliges una tarea, queda cumplida al guardar el documento.";

  it("con la privacidad por defecto dice que los fondos conectados pueden ver el documento", () => {
    setup(true);
    expect(screen.getByText(`${base} Con la privacidad elegida, tus fondos conectados pueden ver el documento.`)).toBeInTheDocument();
    expect(screen.queryByText(/solo si/)).not.toBeInTheDocument();
  });

  it("al elegir Privado dice que el fondo lo ve solo si se comparte el documento o su carpeta", () => {
    setup(true);
    fireEvent.change(screen.getByLabelText("Privacidad"), { target: { value: "private" } });
    expect(screen.getByText(`${base} Con la privacidad elegida, el fondo lo ve solo si compartes con él el documento o su carpeta.`)).toBeInTheDocument();
    expect(screen.queryByText(/pueden ver el documento/)).not.toBeInTheDocument();
  });

  it("a un miembro le dice quién puede compartirlo", () => {
    setup(false);
    expect(screen.getByText(`${base} El fondo lo ve solo si quien administra tu startup comparte con él el documento o su carpeta.`)).toBeInTheDocument();
  });
});
