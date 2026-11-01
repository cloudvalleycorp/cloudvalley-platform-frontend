import { describe, expect, it, vi, beforeAll } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MetricPicker } from "@/components/ingest/MetricPicker";
import type { MetricDef } from "@/lib/metrics";

beforeAll(() => {
  // cmdk y Radix usan APIs que jsdom no trae.
  class RO {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = RO;
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  Element.prototype.releasePointerCapture = vi.fn();
});

const metric = (id: string, name: string, over: Partial<MetricDef> = {}): MetricDef =>
  ({ id, name, category: "general", metric_type: "input", value_type: "money", unit: "USD", ...over }) as unknown as MetricDef;

describe("MetricPicker: pocas métricas", () => {
  const few = [metric("a", "Alfa"), metric("b", "Beta"), metric("calc", "Runway", { metric_type: "calculated" })];

  it("lista todas, y las que se calculan solas quedan visibles pero deshabilitadas", () => {
    render(<MetricPicker id="p" label="Métrica" value={null} onChange={vi.fn()} metrics={few} emptyLabel="No cargar" />);
    const select = screen.getByLabelText("Métrica") as HTMLSelectElement;
    const options = [...select.options].map((o) => [o.textContent, o.disabled]);
    expect(options).toContainEqual(["Alfa", false]);
    expect(options).toContainEqual(["Runway", true]);
  });

  it("las sugeridas van en su propio grupo, primero", () => {
    render(<MetricPicker id="p" label="Métrica" value={null} onChange={vi.fn()} metrics={few} suggestions={[{ metricId: "b", reason: "x", score: 2 }]} emptyLabel="No cargar" />);
    const select = screen.getByLabelText("Métrica") as HTMLSelectElement;
    expect(select.querySelector("optgroup")?.getAttribute("label")).toBe("Sugeridas");
    expect(select.querySelector("optgroup option")?.textContent).toBe("Beta");
  });

  it("elegir y crear una métrica nueva", () => {
    const onChange = vi.fn();
    const onCreateNew = vi.fn();
    render(<MetricPicker id="p" label="Métrica" value={null} onChange={onChange} metrics={few} emptyLabel="No cargar" onCreateNew={onCreateNew} />);
    const select = screen.getByLabelText("Métrica");
    fireEvent.change(select, { target: { value: "a" } });
    expect(onChange).toHaveBeenCalledWith("a");
    fireEvent.change(select, { target: { value: "__new_metric__" } });
    expect(onCreateNew).toHaveBeenCalled();
  });
});

describe("MetricPicker: muchas métricas", () => {
  const many = [
    ...Array.from({ length: 49 }, (_, i) => metric(`m${i}`, `Métrica ${i}`)),
    metric("runway", "Runway", { metric_type: "calculated" }),
  ];

  it("pasa a un selector con búsqueda que muestra todas, sin crecer la página", () => {
    render(<MetricPicker id="p" label="Métrica" value={null} onChange={vi.fn()} metrics={many} emptyLabel="No cargar" />);
    const trigger = screen.getByRole("combobox", { name: "Métrica" });
    expect(trigger.tagName).toBe("BUTTON");
    fireEvent.click(trigger);
    expect(screen.getByPlaceholderText("Buscar entre 50 métricas")).toBeTruthy();
    expect(screen.getAllByRole("option").length).toBeGreaterThanOrEqual(50);
  });

  it("buscar filtra y elegir cierra y avisa", () => {
    const onChange = vi.fn();
    render(<MetricPicker id="p" label="Métrica" value={null} onChange={onChange} metrics={many} emptyLabel="No cargar" />);
    fireEvent.click(screen.getByRole("combobox", { name: "Métrica" }));
    fireEvent.change(screen.getByPlaceholderText("Buscar entre 50 métricas"), { target: { value: "Métrica 7" } });
    // la búsqueda es difusa: trae "Métrica 7" y también 17, 27, 37 y 47, pero no las 50
    const options = screen.getAllByRole("option");
    expect(options.length).toBeLessThan(10);
    fireEvent.click(within(screen.getByRole("listbox")).getByText("Métrica 7"));
    expect(onChange).toHaveBeenCalledWith("m7");
  });

  it("las que se calculan solas se ven pero no se pueden elegir", () => {
    const onChange = vi.fn();
    render(<MetricPicker id="p" label="Métrica" value={null} onChange={onChange} metrics={many} emptyLabel="No cargar" />);
    fireEvent.click(screen.getByRole("combobox", { name: "Métrica" }));
    fireEvent.change(screen.getByPlaceholderText("Buscar entre 50 métricas"), { target: { value: "Runway" } });
    const option = screen.getByRole("option");
    expect(option.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText(/Se calcula sola, no recibe valores/)).toBeTruthy();
    fireEvent.click(option);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("sin resultados explica qué hacer", () => {
    render(<MetricPicker id="p" label="Métrica" value={null} onChange={vi.fn()} metrics={many} emptyLabel="No cargar" />);
    fireEvent.click(screen.getByRole("combobox", { name: "Métrica" }));
    fireEvent.change(screen.getByPlaceholderText("Buscar entre 50 métricas"), { target: { value: "zzzzzz" } });
    expect(screen.getByText(/Ninguna métrica se llama así/)).toBeTruthy();
  });
});
