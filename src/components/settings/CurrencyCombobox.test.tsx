import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { CurrencyCombobox } from "./CurrencyCombobox";

globalThis.ResizeObserver =
  globalThis.ResizeObserver ??
  (class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver);

const LIST = ["ARS", "BRL", "EUR", "JPY", "KWD", "USD"];

const renderIt = (props: Partial<React.ComponentProps<typeof CurrencyCombobox>> = {}) => {
  const onChange = vi.fn();
  render(<CurrencyCombobox id="cur" value={null} onChange={onChange} currencies={LIST} label="Moneda base" {...props} />);
  return onChange;
};
const openIt = () => fireEvent.click(screen.getByRole("combobox"));

describe("CurrencyCombobox", () => {
  it("anuncia la moneda elegida con su nombre en español y el código", () => {
    renderIt({ value: "USD" });
    expect(screen.getByRole("combobox")).toHaveAccessibleName("Moneda base: Dólar estadounidense (USD)");
  });

  it("sin moneda elegida lo dice y muestra el texto de ayuda, sin prefijar ninguna", () => {
    renderIt();
    const btn = screen.getByRole("combobox");
    expect(btn).toHaveAccessibleName("Moneda base: sin elegir");
    expect(btn).toHaveTextContent("Elegir una moneda");
  });

  it("botón de 44 px y ancho completo, como el selector de huso", () => {
    renderIt();
    expect(screen.getByRole("combobox").className).toMatch(/min-h-control-touch/);
    expect(screen.getByRole("combobox").className).toMatch(/w-full/);
  });

  it("busca por nombre en español sin tildes y por código", () => {
    renderIt();
    openIt();
    const search = screen.getByPlaceholderText("Buscar por nombre o código");
    fireEvent.change(search, { target: { value: "dolar" } });
    expect(screen.getByRole("option", { name: /\(USD\)$/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /\(EUR\)$/ })).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: "kwd" } });
    expect(screen.getByRole("option", { name: /\(KWD\)$/ })).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "zzzz" } });
    expect(screen.getByText("No hay monedas que coincidan con la búsqueda.")).toBeInTheDocument();
  });

  it("elegir una opción llama a onChange con el código y cierra", () => {
    const onChange = renderIt();
    openIt();
    fireEvent.click(screen.getByRole("option", { name: /\(JPY\)$/ }));
    expect(onChange).toHaveBeenCalledWith("JPY");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("con teclado: flechas y Enter eligen una moneda", () => {
    const onChange = renderIt();
    openIt();
    const search = screen.getByPlaceholderText("Buscar por nombre o código");
    fireEvent.change(search, { target: { value: "real" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("BRL");
  });

  it("primero las fijadas, después la sugerida y después el resto, sin repetir", async () => {
    renderIt({ pinned: ["ARS", "EUR", null, "ARS"], suggested: "JPY" });
    openIt();
    const listbox = await screen.findByRole("listbox");
    const codes = within(listbox)
      .getAllByRole("option")
      .map((o) => o.textContent?.match(/\((\w{3})\)$/)?.[1]);
    expect(codes.slice(0, 3)).toEqual(["ARS", "EUR", "JPY"]);
    expect(codes).toHaveLength(LIST.length);
    expect(screen.getByText("Moneda base y monedas ya usadas")).toBeInTheDocument();
    expect(screen.getByText("Sugerida por la región")).toBeInTheDocument();
  });

  it("una sugerida que ya está fijada no se repite como sugerida", () => {
    renderIt({ pinned: ["ARS"], suggested: "ARS" });
    openIt();
    expect(screen.queryByText("Sugerida por la región")).not.toBeInTheDocument();
  });

  it("un valor guardado que la lista no trae igual se ve y se puede mantener", () => {
    renderIt({ value: "XCG" });
    expect(screen.getByRole("combobox")).toHaveAccessibleName(/XCG/);
    openIt();
    expect(screen.getAllByRole("option").some((o) => o.textContent?.includes("XCG"))).toBe(true);
  });

  it("Escape dentro del buscador no llega al formulario que lo contiene", () => {
    const outer = vi.fn();
    render(
      <div onKeyDown={(e) => e.key === "Escape" && outer()}>
        <CurrencyCombobox value={null} onChange={vi.fn()} currencies={LIST} />
      </div>,
    );
    openIt();
    fireEvent.keyDown(screen.getByPlaceholderText("Buscar por nombre o código"), { key: "Escape" });
    expect(outer).not.toHaveBeenCalled();
  });

  it("al abrir hace scroll a la opción actual", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderIt({ value: "KWD" });
    openIt();
    await screen.findByRole("option", { name: /\(KWD\)$/ });
    await vi.waitFor(() => expect(scroll).toHaveBeenCalled());
  });

  it("deshabilitado no abre", () => {
    renderIt({ disabled: true });
    expect(screen.getByRole("combobox")).toBeDisabled();
  });

  it("el texto no usa voseo, guiones largos, emojis ni exclamaciones", () => {
    renderIt({ pinned: ["ARS"], suggested: "JPY" });
    openIt();
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/[—!¡]/);
    expect(text).not.toMatch(/Elegí|Buscá|Probá/);
  });
});
