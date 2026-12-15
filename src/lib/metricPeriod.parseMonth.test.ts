import { describe, expect, it } from "vitest";
import { parseMonthParam } from "@/lib/metricPeriod";

const now = new Date(2026, 11, 15);

describe("parseMonthParam (?mes del Overview)", () => {
  it("acepta AAAA-MM pasado o en curso", () => {
    expect(parseMonthParam("2026-12", now)).toEqual({ month: 12, year: 2026 });
    expect(parseMonthParam("2025-03", now)).toEqual({ month: 3, year: 2025 });
  });
  it("rechaza un mes futuro, un formato roto o vacío", () => {
    expect(parseMonthParam("2027-01", now)).toBeNull();
    expect(parseMonthParam("2026-13", now)).toBeNull();
    expect(parseMonthParam("2026-1", now)).toBeNull();
    expect(parseMonthParam("abc", now)).toBeNull();
    expect(parseMonthParam(null, now)).toBeNull();
  });
});
