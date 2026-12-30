import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { UploadDialog } from "@/components/dataRoom/UploadDialog";

const setup = () => {
  const onSubmit = vi.fn();
  render(<UploadDialog open onOpenChange={() => {}} folderLabel="Raíz" tasks={[]} onSubmit={onSubmit} />);
  return { onSubmit };
};
const pick = (file: File) => fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Guardar documento" }));

describe("UploadDialog: archivo primero y nombre propuesto (AUD-570)", () => {
  it("el archivo va antes del nombre y el nombre se propone desde el archivo", () => {
    const { onSubmit } = setup();
    const labels = screen.getAllByText(/^(Archivo|Tarea que cumple \(opcional\)|Nombre)$/).map((n) => n.textContent);
    expect(labels).toEqual(["Archivo", "Tarea que cumple (opcional)", "Nombre"]);
    expect(screen.getByText("Si no lo cambias, usamos el nombre del archivo.")).toBeInTheDocument();
    pick(new File(["x"], "estados_financieros_2026.pdf"));
    expect(screen.getByPlaceholderText("Nombre del documento")).toHaveValue("estados financieros 2026");
    save();
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "estados financieros 2026" }));
  });

  it("un archivo rechazado no deja su nombre propuesto en el campo", () => {
    setup();
    pick(new File(["x"], "virus.exe"));
    expect(screen.getByPlaceholderText("Nombre del documento")).toHaveValue("");
  });

  it("un nombre escrito a mano no se pisa al cambiar de archivo", () => {
    setup();
    fireEvent.change(screen.getByPlaceholderText("Nombre del documento"), { target: { value: "Mi nombre" } });
    pick(new File(["x"], "otro.pdf"));
    expect(screen.getByPlaceholderText("Nombre del documento")).toHaveValue("Mi nombre");
  });
});

describe("UploadDialog: errores en el campo y foco (AUD-549, AUD-362)", () => {
  it("sin archivo muestra el error junto al campo y enfoca el archivo", () => {
    const { onSubmit } = setup();
    fireEvent.change(screen.getByPlaceholderText("Nombre del documento"), { target: { value: "Doc" } });
    save();
    expect(screen.getByRole("alert")).toHaveTextContent("Elige un archivo para subir.");
    expect(document.querySelector('input[type="file"]')).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("sin nombre muestra el error junto al campo y enfoca el nombre", () => {
    setup();
    pick(new File(["x"], "ok.pdf"));
    fireEvent.change(screen.getByPlaceholderText("Nombre del documento"), { target: { value: "  " } });
    save();
    expect(screen.getByRole("alert")).toHaveTextContent("Ponle un nombre al documento.");
    expect(screen.getByPlaceholderText("Nombre del documento")).toHaveFocus();
  });

  it("el selector de archivo limita los tipos y el nombre tiene largo máximo", () => {
    setup();
    expect(document.querySelector('input[type="file"]')).toHaveAttribute("accept", expect.stringContaining(".pdf"));
    expect(screen.getByPlaceholderText("Nombre del documento")).toHaveAttribute("maxlength", "150");
  });

  it("un nombre de archivo larguísimo se propone recortado a 150", () => {
    setup();
    pick(new File(["x"], `${"a".repeat(300)}.pdf`));
    expect((screen.getByPlaceholderText("Nombre del documento") as HTMLInputElement).value).toHaveLength(150);
  });
});
