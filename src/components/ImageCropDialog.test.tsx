import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { ImageCropDialog } from "@/components/ImageCropDialog";
import { ImageUploadField } from "@/components/ImageUploadField";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

// jsdom no decodifica imágenes: el stub dispara onload u onerror según el modo.
let imageMode: "load" | "error" = "load";
class StubImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 100;
  naturalHeight = 100;
  // Radix Avatar también usa Image y escucha eventos.
  addEventListener() {}
  removeEventListener() {}
  private _src = "";
  get src() {
    return this._src;
  }
  set src(v: string) {
    this._src = v;
    setTimeout(() => (imageMode === "load" ? this.onload?.() : this.onerror?.()), 0);
  }
}

// Radix Slider/Dialog usan ResizeObserver, que jsdom no trae.
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const origImage = globalThis.Image;

beforeEach(() => {
  imageMode = "load";
  vi.mocked(toast.error).mockClear();
  (globalThis as unknown as { Image: unknown }).Image = StubImage;
  URL.createObjectURL = vi.fn(() => "blob:stub");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  globalThis.Image = origImage;
  vi.restoreAllMocks();
});

const png = () => new File(["x"], "a.png", { type: "image/png" });

describe("ImageCropDialog", () => {
  it("si la imagen no se puede leer, avisa y cancela", async () => {
    imageMode = "error";
    const onCancel = vi.fn();
    render(<ImageCropDialog file={png()} onCancel={onCancel} onConfirm={vi.fn()} />);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("No pudimos leer esa imagen. Prueba con otra en PNG, JPG o WEBP.")
    );
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("si toBlob devuelve null, avisa y no confirma", async () => {
    const onConfirm = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb) => cb(null));
    render(<ImageCropDialog file={png()} onCancel={vi.fn()} onConfirm={onConfirm} />);
    const btn = await screen.findByRole("button", { name: "Usar esta imagen" });
    fireEvent.click(btn);
    expect(toast.error).toHaveBeenCalledWith("No pudimos preparar la imagen. Prueba de nuevo o elige otra.");
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("si no hay contexto 2d, avisa", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    render(<ImageCropDialog file={png()} onCancel={vi.fn()} onConfirm={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Usar esta imagen" }));
    expect(toast.error).toHaveBeenCalledWith("No pudimos preparar la imagen. Prueba de nuevo o elige otra.");
  });
});

describe("ImageUploadField", () => {
  it("un tipo no permitido no abre el recorte y muestra el aviso", async () => {
    render(<ImageUploadField imageUrl={null} fallback="A" uploading={false} onSelect={vi.fn()} />);
    const input = screen.getByLabelText("Subir foto de perfil") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "a.gif", { type: "image/gif" })] } });
    expect(toast.error).toHaveBeenCalledWith("Solo se aceptan imágenes PNG, JPG o WEBP.");
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
