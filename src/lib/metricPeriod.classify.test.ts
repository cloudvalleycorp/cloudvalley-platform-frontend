import { describe, expect, it } from "vitest";
import { classifyMonthParam, monthLongLabel, monthsBetween, oldestSelectableMonth, parseMonthParam } from "@/lib/metricPeriod";

const now = new Date(2026, 11, 15);
const oldest = oldestSelectableMonth(now);

describe("classifyMonthParam (?mes de la ficha del fondo)", () => {
  it("el más viejo elegible son 36 meses contando el actual", () => {
    expect(oldest).toEqual({ month: 1, year: 2024 });
  });
  it("ok: del mes más viejo elegible al mes en curso", () => {
    expect(classifyMonthParam("2024-01", now, oldest)).toBe("ok");
    expect(classifyMonthParam("2026-09", now, oldest)).toBe("ok");
    expect(classifyMonthParam("2026-12", now, oldest)).toBe("ok");
  });
  it("too_old: un mes antes del más viejo elegible", () => {
    expect(classifyMonthParam("2023-12", now, oldest)).toBe("too_old");
  });
  it("future: un mes que todavía no empezó", () => {
    expect(classifyMonthParam("2027-01", now, oldest)).toBe("future");
  });
  it("invalid: sin cero, mes 13, texto o vacío", () => {
    for (const v of ["2026-9", "2026-13", "abc", "", null]) expect(classifyMonthParam(v, now, oldest)).toBe("invalid");
  });
  it("parseMonthParam no cambia (Metrics.tsx lo usa)", () => {
    expect(parseMonthParam("2026-09", now)).toEqual({ month: 9, year: 2026 });
    expect(parseMonthParam("2027-01", now)).toBeNull();
  });
  it("monthLongLabel y monthsBetween", () => {
    expect(monthLongLabel({ month: 9, year: 2026 })).toBe("septiembre 2026");
    expect(monthsBetween({ month: 5, year: 2021 }, { month: 12, year: 2026 })).toBe(67);
  });
});
