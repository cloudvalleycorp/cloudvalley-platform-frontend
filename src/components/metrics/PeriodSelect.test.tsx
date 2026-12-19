import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PeriodSelect } from "@/components/metrics/PeriodSelect";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3));
});
afterEach(() => vi.useRealTimers());

const labels = () => {
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
  return screen.getAllByRole("option").map((o) => o.textContent);
};

describe("PeriodSelect", () => {
  it("sin options: los últimos 12 meses desde hoy, como siempre", () => {
    render(<PeriodSelect period={{ month: 12, year: 2026 }} onChange={() => {}} />);
    const l = labels();
    expect(l).toHaveLength(12);
    expect(l[0]).toBe("Dic 2026");
    expect(l[11]).toBe("Ene 2026");
  });
  it("sin options, un mes más viejo se agrega al final (comportamiento previo)", () => {
    render(<PeriodSelect period={{ month: 3, year: 2025 }} onChange={() => {}} />);
    expect(labels()[12]).toBe("Mar 2025");
  });
  it("con options: solo esas, en ese orden, y el mes en curso lleva su rótulo", () => {
    render(<PeriodSelect period={{ month: 11, year: 2026 }} onChange={() => {}} options={["2026-12", "2026-11"]} />);
    expect(labels()).toEqual(["Dic 2026 (en curso)", "Nov 2026"]);
  });
  it("elegir una opción devuelve mes y año numéricos", () => {
    const onChange = vi.fn();
    render(<PeriodSelect period={{ month: 11, year: 2026 }} onChange={onChange} options={["2026-11", "2026-9"]} />);
    labels();
    fireEvent.click(screen.getByRole("option", { name: "Sep 2026" }));
    expect(onChange).toHaveBeenCalledWith({ month: 9, year: 2026 });
  });
});
