import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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

describe("UploadDialog: una sola línea de visibilidad (FND-24)", () => {
  const dialog = (props: Partial<React.ComponentProps<typeof UploadDialog>>) =>
    render(<UploadDialog open onOpenChange={() => {}} folderLabel="Raíz" tasks={[]} onSubmit={vi.fn()} {...props} />);
  const choosePrivate = () => fireEvent.change(screen.getByLabelText("Privacidad"), { target: { value: "private" } });

  it("la ayuda de la tarea ya no repite la visibilidad", () => {
    dialog({ isOwner: true, folderSharing: "shared" });
    expect(screen.getByText("Si eliges una tarea, queda cumplida al guardar el documento.")).toBeInTheDocument();
    expect(screen.queryByText(/privacidad elegida/)).not.toBeInTheDocument();
  });

  it.each(["shared", "private", "unknown"] as const)("dueño con Visible elegida (carpeta %s): lo ven todos sus fondos", (state) => {
    dialog({ isOwner: true, folderSharing: state, folderShareNames: ["Fondo A"] });
    expect(screen.getByRole("option", { name: "Visible para tus fondos conectados" })).toBeInTheDocument();
    expect(screen.getByText("Lo verán todos tus fondos conectados apenas lo subas, también los que conectes después.")).toBeInTheDocument();
    expect(screen.queryByText(/Esta carpeta está compartida con/)).not.toBeInTheDocument();
  });

  it("dueño, opción privada, un fondo: singular", () => {
    dialog({ isOwner: true, folderSharing: "shared", folderShareNames: ["Fondo A"] });
    choosePrivate();
    expect(screen.getByRole("option", { name: "Solo los fondos con acceso a la carpeta" })).toBeInTheDocument();
    expect(screen.getByText("Esta carpeta está compartida con Fondo A: lo verá apenas lo subas.")).toBeInTheDocument();
    expect(screen.queryByText("Lo verán todos tus fondos conectados apenas lo subas, también los que conectes después.")).not.toBeInTheDocument();
  });

  it("dueño, opción privada, varios fondos: plural", () => {
    dialog({ isOwner: true, folderSharing: "shared", folderShareNames: ["Fondo A", "Fondo B"] });
    choosePrivate();
    expect(screen.getByText("Esta carpeta está compartida con Fondo A y Fondo B: lo verán apenas lo subas.")).toBeInTheDocument();
  });

  it("dueño, opción privada, compartida sin nombres cargados: al menos un fondo", () => {
    dialog({ isOwner: true, folderSharing: "shared" });
    choosePrivate();
    expect(screen.getByText("Esta carpeta está compartida con al menos un fondo: lo verá apenas lo subas.")).toBeInTheDocument();
  });

  it("dueño, opción privada, carpeta privada confirmada", () => {
    dialog({ isOwner: true, folderSharing: "private" });
    choosePrivate();
    expect(screen.getByRole("option", { name: "Privado, solo tu startup" })).toBeInTheDocument();
    expect(screen.getByText("Ningún fondo lo verá hasta que lo compartas.")).toBeInTheDocument();
  });

  it("dueño, opción privada, sin saber: no afirma privacidad y lo dice", () => {
    dialog({ isOwner: true, folderSharing: "unknown" });
    choosePrivate();
    expect(screen.getByRole("option", { name: "Privado, salvo que la carpeta esté compartida" })).toBeInTheDocument();
    expect(screen.getByText("No pudimos comprobar si esta carpeta está compartida. Si lo está, los fondos con acceso lo verán apenas lo subas.")).toBeInTheDocument();
  });

  it("siempre hay una línea de visibilidad y se cambia por otra, no se suma (el botón Guardar no se corre)", () => {
    dialog({ isOwner: true, folderSharing: "private" });
    const lines = () => ["Lo verán todos tus fondos conectados apenas lo subas, también los que conectes después.", "Ningún fondo lo verá hasta que lo compartas."].filter((t) => screen.queryByText(t));
    expect(lines()).toEqual(["Lo verán todos tus fondos conectados apenas lo subas, también los que conectes después."]);
    choosePrivate();
    expect(lines()).toEqual(["Ningún fondo lo verá hasta que lo compartas."]);
  });

  it.each([
    ["shared", "Esta carpeta está compartida con al menos un fondo: lo verá apenas lo subas."],
    ["private", "Ahora esta carpeta no está compartida. El fondo lo verá si quien administra tu startup comparte el documento o la carpeta."],
    ["unknown", "El fondo lo verá solo si quien administra tu startup comparte este documento o esta carpeta."],
  ] as const)("miembro, %s: sin selector y con su texto", (state, text) => {
    dialog({ isOwner: false, folderSharing: state });
    expect(screen.queryByLabelText("Privacidad")).not.toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByText(/queda privado|no lo verá a menos/)).not.toBeInTheDocument();
  });
});

describe("UploadDialog: la línea de visibilidad no mueve el botón Guardar", () => {
  it("reserva el alto de 3 líneas con tokens (el diálogo está centrado: si el texto cambia de alto, el botón salta bajo el cursor)", () => {
    setup(true);
    const line = screen.getByText(/Lo verán todos tus fondos conectados/);
    expect(line.className).toMatch(/visibilityLine/);
    const css = readFileSync(resolve(process.cwd(), "src/components/dataRoom/dataRoom.module.css"), "utf8");
    expect(css).toMatch(/\.visibilityLine\s*\{[^}]*min-height:\s*calc\(3 \* var\(--text-sm\) \* var\(--leading-normal\)\)/);
  });
  it("también el miembro (sin selector) lleva la línea reservada", () => {
    setup(false);
    expect(screen.getByText(/El fondo lo verá solo si quien administra tu startup/).className).toMatch(/visibilityLine/);
  });
});

