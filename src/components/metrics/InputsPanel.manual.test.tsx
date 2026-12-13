import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { InputsPanel } from "@/components/metrics/InputsPanel";
import type { MetricDef } from "@/lib/metrics";
import type { SubmitTextOutcome } from "@/lib/financialData";

const cac = { id: "cac", name: "CAC", category: "revenue", metric_type: "input", input_key: "cac", value_type: "money", unit: "USD", description: "Costo de adquirir un cliente.", source: null, source_connection_id: null, currency: null } as unknown as MetricDef;
const synced = { ...cac, id: "mrr", name: "MRR", input_key: "mrr", source: "sheet", source_connection_id: "x" } as unknown as MetricDef;

type Submit = (key: string, text: string | number, currency: string | null, period: string) => Promise<SubmitTextOutcome>;
const saved: SubmitTextOutcome = { status: "saved", currencyMissing: false };

function setup(over: Partial<React.ComponentProps<typeof InputsPanel>> = {}) {
  const props = {
    inputs: [cac],
    values: {},
    numberFormat: "es" as const,
    period: "2026-01",
    onSubmit: vi.fn<Submit>().mockResolvedValue(saved),
    onInfo: vi.fn(),
    recordIds: {},
    periodLabel: "ene 2026",
    onCorrect: vi.fn().mockResolvedValue(true),
    onRemove: vi.fn().mockResolvedValue(true),
    baseCurrency: "USD",
    ...over,
  } as React.ComponentProps<typeof InputsPanel>;
  render(
    <MemoryRouter>
      <InputsPanel {...props} />
    </MemoryRouter>
  );
  return props;
}
const open = () => fireEvent.click(screen.getByRole("button", { name: /Cargar CAC/ }));
const type = (v: string) => fireEvent.change(screen.getByLabelText("CAC"), { target: { value: v } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
const currencyBox = (name = "CAC") => screen.queryByRole("combobox", { name: new RegExp(`^Moneda de ${name}:`) });
const pickCurrency = (code: string, name = "CAC") => {
  fireEvent.click(currencyBox(name)!);
  // Por texto y no por rol: el nombre accesible de ~160 opciones hace lento a getByRole.
  fireEvent.click(screen.getAllByText(new RegExp(`\\(${code}\\)$`)).find((el) => el.closest("[role=option]"))!);
};

globalThis.ResizeObserver =
  globalThis.ResizeObserver ??
  (class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver);

describe("InputsPanel: carga manual con moneda y sin dato", () => {
  it("un faltante dice Sin dato con la acción Cargar valor visible, nunca 0 ni un guion", () => {
    setup();
    expect(screen.getByText("Sin dato")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Cargar CAC/ }).textContent).toMatch(/Cargar valor/);
    expect(screen.queryByText("0")).toBeNull();
    expect(screen.queryByText("—")).toBeNull();
  });

  it("el campo es de texto con inputMode decimal y muestra el ejemplo del formato de la startup", () => {
    setup();
    open();
    const input = screen.getByLabelText("CAC") as HTMLInputElement;
    expect(input.type).toBe("text");
    expect(input.inputMode).toBe("decimal");
    expect(screen.getByText(/1\.234,56/)).toBeTruthy();
  });

  it("la moneda es un buscador de todas las monedas ISO, con la moneda base precargada (D65)", () => {
    setup();
    open();
    const box = currencyBox()!;
    expect(box).toHaveAccessibleName(/\(USD\)$/);
    fireEvent.click(box);
    const options = screen.getAllByRole("option").map((o) => o.textContent ?? "");
    expect(options.length).toBeGreaterThan(100);
    expect(options[0]).toMatch(/\(USD\)$/); // la base va primero
    expect(options.some((o) => /\(JPY\)$/.test(o))).toBe(true); // fuera de la lista vieja de 13
    expect(options.some((o) => /\(XAU\)$/.test(o))).toBe(false); // metales y fondos excluidos
  });

  it("primero la moneda base y las ya usadas por la startup, después el resto; la moneda puede ser otra", async () => {
    const p = setup({ baseCurrency: "ARS", currencies: { otra: "EUR" }, valuesByCurrency: { mix: { BRL: 1, none: 2 } } });
    open();
    fireEvent.click(currencyBox()!);
    const pinned = screen.getByRole("group", { name: "Moneda base y monedas ya usadas" });
    const codes = Array.from(pinned.querySelectorAll("[role=option]")).map((o) => o.textContent?.match(/\((\w{3})\)$/)?.[1]);
    expect(codes).toEqual(["ARS", "EUR", "BRL"]);
    fireEvent.change(screen.getByPlaceholderText("Buscar por nombre o código"), { target: { value: "yen" } });
    fireEvent.click(screen.getByRole("option", { name: /\(JPY\)$/ }));
    type("1.234");
    save();
    await waitFor(() => expect(p.onSubmit).toHaveBeenCalledWith("cac", "1.234", "JPY", "2026-01"));
  });

  it("el ejemplo va como ayuda bajo el campo, no como placeholder que parece un dato cargado (FND-37)", () => {
    setup();
    open();
    expect(screen.getByLabelText("CAC")).not.toHaveAttribute("placeholder");
    expect(screen.getByText(/^Ejemplo: /)).toBeInTheDocument();
  });

  it("guarda el monto como texto tal cual con la moneda, y solo con Enter o Guardar", async () => {
    const p = setup();
    open();
    pickCurrency("USD");
    type("1.234,56");
    fireEvent.blur(screen.getByLabelText("CAC"));
    expect(p.onSubmit).not.toHaveBeenCalled();
    save();
    await waitFor(() => expect(p.onSubmit).toHaveBeenCalledWith("cac", "1.234,56", "USD", "2026-01"));
  });

  it("Enter guarda y Escape cancela sin guardar", async () => {
    const p = setup();
    open();
    type("50");
    fireEvent.keyDown(screen.getByLabelText("CAC"), { key: "Escape" });
    expect(screen.queryByLabelText("CAC")).toBeNull();
    expect(p.onSubmit).not.toHaveBeenCalled();
    open();
    type("50");
    fireEvent.keyDown(screen.getByLabelText("CAC"), { key: "Enter" });
    await waitFor(() => expect(p.onSubmit).toHaveBeenCalledTimes(1));
  });

  it("un campo vacío no envía nada y sigue en Sin dato", async () => {
    const p = setup();
    open();
    type("   ");
    save();
    await waitFor(() => expect(screen.queryByLabelText("CAC")).toBeNull());
    expect(p.onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText("Sin dato")).toBeTruthy();
  });

  it("sin moneda base y sin elegir una, bloquea el guardado de un valor de dinero (D65)", async () => {
    const p = setup({ baseCurrency: null });
    open();
    type("500");
    save();
    expect(await screen.findByText("Elige la moneda de este valor")).toBeTruthy();
    expect(p.onSubmit).not.toHaveBeenCalled();
    pickCurrency("ARS");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(p.onSubmit).toHaveBeenCalledWith("cac", "500", "ARS", "2026-01"));
  });

  it("un porcentaje o un conteo no lleva moneda y no se bloquea", async () => {
    const churn = { ...cac, id: "churn", name: "Churn", input_key: "churn", value_type: "percentage" } as unknown as MetricDef;
    const p = setup({ inputs: [churn], baseCurrency: null });
    fireEvent.click(screen.getByRole("button", { name: /Cargar Churn/ }));
    expect(currencyBox("Churn")).toBeNull();
    fireEvent.change(screen.getByLabelText("Churn"), { target: { value: "5" } });
    save();
    await waitFor(() => expect(p.onSubmit).toHaveBeenCalledWith("churn", "5", null, "2026-01"));
  });

  it("ambiguo: pregunta con las dos opciones inequívocas y no guarda hasta elegir", async () => {
    const onSubmit = vi
      .fn<Submit>()
      .mockResolvedValueOnce({ status: "ambiguous", candidates: ["1234", "1.234"] })
      .mockResolvedValueOnce(saved);
    setup({ onSubmit });
    open();
    type("1.234");
    save();
    expect(await screen.findByText("¿Quisiste escribir 1234 o 1.234?")).toBeTruthy();
    expect(screen.queryByText("Guardado")).toBeNull();
    expect(screen.getByRole("button", { name: "1.234 (sin decimales)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "1,234 (con decimales)" }));
    // el segundo envío es un NÚMERO: reenviar la cadena "1.234" volvería a ser ambiguo
    await waitFor(() => expect(onSubmit).toHaveBeenLastCalledWith("cac", 1.234, "USD", "2026-01"));
  });

  it("ambiguo: elegir la lectura entera envía el número 1234", async () => {
    const onSubmit = vi
      .fn<Submit>()
      .mockResolvedValueOnce({ status: "ambiguous", candidates: ["1234", "1.234"] })
      .mockResolvedValueOnce(saved);
    setup({ onSubmit });
    open();
    type("1.234");
    save();
    fireEvent.click(await screen.findByRole("button", { name: "1.234 (sin decimales)" }));
    await waitFor(() => expect(onSubmit).toHaveBeenLastCalledWith("cac", 1234, "USD", "2026-01"));
  });

  it("un cero real se envía", async () => {
    const p = setup();
    open();
    type("0");
    save();
    await waitFor(() => expect(p.onSubmit).toHaveBeenCalledWith("cac", "0", "USD", "2026-01"));
  });

  it("al cambiar de período el borrador desaparece y no se envía nada", () => {
    const props = { inputs: [cac], values: {}, numberFormat: "es" as const, period: "2026-01", onSubmit: vi.fn<Submit>().mockResolvedValue(saved), onInfo: vi.fn() };
    const { rerender } = render(
      <MemoryRouter>
        <InputsPanel {...props} />
      </MemoryRouter>
    );
    open();
    type("500");
    rerender(
      <MemoryRouter>
        <InputsPanel {...props} period="2026-02" />
      </MemoryRouter>
    );
    expect(screen.queryByLabelText("CAC")).toBeNull();
    expect(screen.getByText("Sin dato")).toBeTruthy();
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  it("una respuesta tardía de otro período se descarta", async () => {
    let resolve!: (o: SubmitTextOutcome) => void;
    const onSubmit = vi.fn<Submit>().mockReturnValue(new Promise<SubmitTextOutcome>((r) => (resolve = r)));
    const props = { inputs: [cac], values: {}, numberFormat: "es" as const, period: "2026-01", onSubmit, onInfo: vi.fn(), baseCurrency: "USD" };
    const { rerender } = render(
      <MemoryRouter>
        <InputsPanel {...props} />
      </MemoryRouter>
    );
    open();
    type("500");
    save();
    await screen.findByRole("button", { name: /Guardando/ });
    rerender(
      <MemoryRouter>
        <InputsPanel {...props} period="2026-02" />
      </MemoryRouter>
    );
    resolve(saved);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText("Guardado")).toBeNull();
    expect(screen.getByText("Sin dato")).toBeTruthy();
  });

  it("mientras guarda, Escape y Cancelar no cierran la fila", async () => {
    const onSubmit = vi.fn<Submit>().mockReturnValue(new Promise<SubmitTextOutcome>(() => {}));
    setup({ onSubmit });
    open();
    type("5");
    save();
    await screen.findByRole("button", { name: /Guardando/ });
    fireEvent.keyDown(screen.getByLabelText("CAC"), { key: "Escape" });
    expect(screen.getByLabelText("CAC")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Cancelar" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("guardado pero sin poder recargar: avisa, no dice Guardado y reintenta", async () => {
    const onSubmit = vi.fn<Submit>().mockResolvedValue({ status: "saved", currencyMissing: false, refreshFailed: true });
    const onReload = vi.fn().mockResolvedValue(true);
    setup({ onSubmit, onReload });
    open();
    type("5");
    save();
    expect(await screen.findByText("Guardado en el servidor, no pudimos actualizar la pantalla. Recarga.")).toBeTruthy();
    expect(screen.queryByText("Guardado")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(onReload).toHaveBeenCalled());
  });

  it("nunca dice Guardado junto a Sin dato", async () => {
    setup(); // el mock dice guardado pero los valores siguen vacíos
    open();
    type("5");
    save();
    await waitFor(() => expect(screen.queryByLabelText("CAC")).toBeNull());
    expect(screen.getByText("Sin dato")).toBeTruthy();
    expect(screen.queryByText("Guardado")).toBeNull();
  });

  it("escribir limpia los avisos y el error", async () => {
    const onSubmit = vi.fn<Submit>().mockResolvedValue({ status: "error", message: "Algo falló." });
    setup({ onSubmit });
    open();
    type("5");
    save();
    await screen.findByText("Algo falló.");
    type("6");
    expect(screen.queryByText("Algo falló.")).toBeNull();
  });

  it("el campo se asocia con la línea de ejemplo", () => {
    setup();
    open();
    const id = screen.getByLabelText("CAC").getAttribute("aria-describedby")!;
    expect(document.getElementById(id)?.textContent).toMatch(/Ejemplo: 1\.234,56/);
  });

  it("corregir muestra el mensaje real del servidor", async () => {
    const onCorrect = vi.fn().mockResolvedValue("Solo el dueño puede corregir.");
    setup({ values: { cac: 10 }, currencies: { cac: "USD" }, recordIds: { cac: "r1" }, onCorrect });
    fireEvent.click(screen.getByRole("button", { name: /Corregir CAC/ }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Solo el dueño puede corregir.")).toBeTruthy();
  });

  it("value_exists: el dueño puede Corregirlo", async () => {
    const onSubmit = vi.fn<Submit>().mockResolvedValue({ status: "exists", recordId: "r9", existingValue: 100 });
    const p = setup({ onSubmit });
    open();
    type("200");
    save();
    expect(await screen.findByText(/Ya hay un valor cargado para este mes/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Corregirlo" }));
    save();
    await waitFor(() => expect(p.onCorrect).toHaveBeenCalledWith("cac", 200, "r9"));
  });

  it("Corregirlo normaliza el borrador y muestra la moneda del registro existente", async () => {
    const onSubmit = vi.fn<Submit>().mockResolvedValue({ status: "exists", recordId: "r9", existingValue: 100 });
    setup({ onSubmit, currencies: { cac: "ARS" } });
    open();
    pickCurrency("USD");
    type("1.234,5");
    save();
    fireEvent.click(await screen.findByRole("button", { name: "Corregirlo" }));
    expect((screen.getByLabelText("CAC") as HTMLInputElement).value).toBe("1.234,5");
    expect(screen.getByText("ARS")).toBeTruthy();
    expect(currencyBox()).toBeNull();
  });

  it("value_exists: un miembro que no es dueño ve el motivo y no puede corregir", async () => {
    const onSubmit = vi.fn<Submit>().mockResolvedValue({ status: "exists", recordId: "r9", existingValue: 100 });
    setup({ onSubmit, onCorrect: undefined, onRemove: undefined });
    open();
    type("200");
    save();
    expect(await screen.findByText(/Ya hay un valor cargado para este mes/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Corregirlo" })).toBeNull();
    expect(screen.getByText(/Esto lo gestiona quien administra tu startup/)).toBeTruthy();
  });

  it("error del servidor junto al campo con reintento, sin cerrar la edición", async () => {
    const onSubmit = vi
      .fn<Submit>()
      .mockResolvedValueOnce({ status: "error", message: "La moneda no es válida." })
      .mockResolvedValueOnce(saved);
    setup({ onSubmit });
    open();
    type("5");
    save();
    expect(await screen.findByText("La moneda no es válida.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByLabelText("CAC")).toBeNull());
  });

  it("mientras guarda deshabilita Guardar y no dice Guardado hasta la confirmación", async () => {
    let resolve!: (o: SubmitTextOutcome) => void;
    const onSubmit = vi.fn<Submit>().mockReturnValue(new Promise<SubmitTextOutcome>((r) => (resolve = r)));
    const props = { inputs: [cac], values: {}, numberFormat: "es" as const, period: "2026-01", onSubmit, onInfo: vi.fn(), baseCurrency: "USD" };
    const { rerender } = render(
      <MemoryRouter>
        <InputsPanel {...props} />
      </MemoryRouter>
    );
    open();
    type("5");
    save();
    const busy = (await screen.findByRole("button", { name: /Guardando/ })) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    expect(screen.queryByText("Guardado")).toBeNull();
    // la recarga trae el valor y recién ahí se confirma
    rerender(
      <MemoryRouter>
        <InputsPanel {...props} values={{ cac: 5 }} currencies={{ cac: "USD" }} recordIds={{ cac: "r1" }} />
      </MemoryRouter>
    );
    resolve(saved);
    expect(await screen.findByText("Guardado")).toBeTruthy();
  });

  it("sin numeración configurada avisa con enlace a Settings y deja cargar", async () => {
    const p = setup({ numberFormat: null });
    expect(screen.getByRole("link", { name: /Configura cómo escribes los números/ }).getAttribute("href")).toMatch(/settings/);
    open();
    type("700");
    save();
    await waitFor(() => expect(p.onSubmit).toHaveBeenCalled());
  });

  it("un valor cargado se ve con su código de moneda", () => {
    setup({ values: { cac: 1234.56 }, currencies: { cac: "USD" }, recordIds: { cac: "r1" } });
    expect(screen.getByText("USD 1.234,56")).toBeTruthy();
  });

  it("varias monedas en un mismo período se ven cada una con su código", () => {
    setup({ values: {}, valuesByCurrency: { cac: { USD: 10, ARS: 2000 } } });
    expect(screen.getByText(/Hay un valor por moneda/)).toBeTruthy();
    expect(screen.getByText("USD 10")).toBeTruthy();
    expect(screen.getByText("ARS 2.000")).toBeTruthy();
  });

  it("una métrica de carga a mano no repite 'Se carga a mano' ni invita a conectar una fuente", () => {
    setup();
    expect(screen.queryByText(/Se carga a mano/)).toBeNull();
    expect(screen.queryByText(/Conectalo a una fuente/)).toBeNull();
    expect(screen.queryByText("Conectar fuente")).toBeNull();
  });

  it("un campo de planilla muestra la línea de origen y no se edita", () => {
    setup({ inputs: [synced], values: { mrr: 10 }, currencies: { mrr: "USD" } });
    expect(screen.getByText(/Viene de la planilla/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Cargar|Corregir/ })).toBeNull();
    expect(screen.getByText("USD 10")).toBeTruthy();
  });

  it("la unidad ya no es una etiqueta gris aparte y el texto no usa jerga", () => {
    setup();
    expect(screen.queryByText("(USD)")).toBeNull();
    expect(screen.queryByText(/datos crudos/i)).toBeNull();
    expect(screen.getByText(/tus números del mes/i)).toBeTruthy();
  });
});
