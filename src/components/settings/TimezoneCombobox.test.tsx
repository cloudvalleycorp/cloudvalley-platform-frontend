import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { TimezoneCombobox, normalizeSearch, offsetLabel, timezoneLabel } from "./TimezoneCombobox";

globalThis.ResizeObserver =
  globalThis.ResizeObserver ??
  (class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver);

const ZONES = ["America/Argentina/Buenos_Aires", "America/Mexico_City", "America/Bogota", "Asia/Tokyo", "UTC"];

const renderIt = (value: string | null = "America/Bogota") =>
  render(<TimezoneCombobox id="tz" value={value} zones={ZONES} suggested={null} onChange={vi.fn()} />);

describe("TimezoneCombobox", () => {
  it("el selector anuncia el huso elegido, no un nombre fijo que lo pisa", () => {
    renderIt("America/Bogota");
    const btn = screen.getByRole("combobox");
    expect(btn).toHaveAccessibleName(/Bogota/);
    expect(btn).toHaveAccessibleName(/Huso horario/);
    expect(btn).toHaveAccessibleName(/UTC-5/);
  });

  it("sin huso elegido lo dice", () => {
    renderIt(null);
    expect(screen.getByRole("combobox")).toHaveAccessibleName(/sin elegir/);
  });

  it("la búsqueda ignora tildes: 'mexico' y 'México' encuentran Mexico_City, 'bogota' y 'Bogotá' a Bogota", () => {
    expect(normalizeSearch("México")).toBe("mexico");
    expect(normalizeSearch("Bogotá")).toBe("bogota");
    renderIt();
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.change(screen.getByPlaceholderText("Buscar por ciudad o país"), { target: { value: "México" } });
    expect(screen.getByRole("option", { name: /Mexico City/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Tokyo/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Buscar por ciudad o país"), { target: { value: "Bogotá" } });
    expect(screen.getByRole("option", { name: /Bogota/ })).toBeInTheDocument();
  });

  it("la búsqueda encuentra por el nombre en español del área ('América')", () => {
    renderIt();
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.change(screen.getByPlaceholderText("Buscar por ciudad o país"), { target: { value: "américa" } });
    expect(screen.getByRole("option", { name: /Bogota/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Tokyo/ })).not.toBeInTheDocument();
  });

  it("offsetLabel no devuelve UTC para un huso inválido", () => {
    expect(offsetLabel("Marte/Olympus_Mons")).toBeNull();
    expect(offsetLabel("America/Bogota")).toBe("UTC-5");
    expect(offsetLabel("UTC")).toBe("UTC");
    expect(offsetLabel("Etc/GMT")).toBe("UTC");
  });

  it("un huso inválido se muestra sin desplazamiento inventado", () => {
    render(<TimezoneCombobox id="tz" value="Marte/Olympus_Mons" zones={ZONES} suggested={null} onChange={vi.fn()} />);
    const btn = screen.getByRole("combobox");
    expect(btn.textContent).toContain("Marte/Olympus Mons");
    expect(btn.textContent).not.toContain("UTC");
  });

  it("al abrir hace scroll a la opción actual", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderIt("Asia/Tokyo");
    fireEvent.click(screen.getByRole("combobox"));
    await screen.findByRole("option", { name: /Tokyo/ });
    await vi.waitFor(() => expect(scroll).toHaveBeenCalled());
    expect(scroll.mock.contexts.some((c) => (c as HTMLElement).textContent?.includes("Tokyo"))).toBe(true);
  });

  it("'UTC' no repite el desplazamiento: 'UTC', no 'UTC (UTC)'", () => {
    expect(timezoneLabel("UTC")).toBe("UTC");
    expect(timezoneLabel("Africa/Abidjan")).toBe("África/Abidjan (UTC)");
    expect(timezoneLabel("America/Argentina/Buenos_Aires")).toBe("América/Argentina/Buenos Aires (UTC-3)");
  });
});
