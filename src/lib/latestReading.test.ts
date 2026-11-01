import { describe, expect, it } from "vitest";
import { latestReading, periodMonthName } from "@/lib/metrics";

describe("latestReading", () => {
  it("usa el último período con dato cuando el mes en curso es null", () => {
    const r = latestReading({ "2026-08": 1449760, "2026-09": 1285280, "2026-10": null });
    expect(r).toEqual({ period: "2026-09", current: 1285280, prev: 1449760, stale: true });
  });

  it("no marca stale si el último período tiene dato", () => {
    const r = latestReading({ "2026-09": 10, "2026-10": 12 });
    expect(r).toEqual({ period: "2026-10", current: 12, prev: 10, stale: false });
  });

  it("sin ningún dato devuelve null, nunca cero", () => {
    expect(latestReading({ "2026-10": null })).toEqual({ period: null, current: null, prev: null, stale: false });
    expect(latestReading({})).toEqual({ period: null, current: null, prev: null, stale: false });
  });

  it("un cero real cuenta como dato", () => {
    expect(latestReading({ "2026-09": 5, "2026-10": 0 }).current).toBe(0);
  });

  it("ignora el orden de las claves", () => {
    expect(latestReading({ "2026-10": 3, "2026-08": 1, "2026-09": 2 }).prev).toBe(2);
  });
});

describe("periodMonthName", () => {
  it("devuelve el mes en español", () => {
    expect(periodMonthName("2026-09")).toBe("septiembre");
  });
});
