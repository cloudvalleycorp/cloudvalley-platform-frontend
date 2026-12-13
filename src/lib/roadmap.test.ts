import { describe, expect, it } from "vitest";
import { dueDatePill } from "@/lib/roadmap";

describe("dueDatePill", () => {
  const now = new Date(2026, 11, 11);
  it("sin año si es del año actual y con año si no", () => {
    expect(dueDatePill("2026-11-03", true, now)).toBe("Venció el 3 de noviembre");
    expect(dueDatePill("2026-12-20", false, now)).toBe("Vence el 20 de diciembre");
    expect(dueDatePill("2025-12-20", true, now)).toBe("Venció el 20 de diciembre de 2025");
    expect(dueDatePill(null, true, now)).toBeNull();
  });
});
