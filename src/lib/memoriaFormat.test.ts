import { describe, expect, it } from "vitest";
import { formatMemoryDateTime, formatRelativeDay } from "./memoriaFormat";

const NOW = new Date("2026-12-21T12:00:00Z").getTime();

describe("formatRelativeDay", () => {
  it("hoy, ayer, hace N días y después la fecha larga", () => {
    expect(formatRelativeDay("2026-12-21T08:00:00Z", NOW)).toBe("hoy");
    expect(formatRelativeDay("2026-12-20T08:00:00Z", NOW)).toBe("ayer");
    expect(formatRelativeDay("2026-12-16T08:00:00Z", NOW)).toBe("hace 5 días");
    expect(formatRelativeDay("2026-10-01T08:00:00Z", NOW)).toMatch(/octubre de 2026/);
  });
  it("sin fecha o inválida: null", () => {
    expect(formatRelativeDay(null, NOW)).toBeNull();
    expect(formatRelativeDay("no es fecha", NOW)).toBeNull();
  });
});

describe("formatMemoryDateTime", () => {
  it("incluye fecha larga y hora", () => {
    expect(formatMemoryDateTime("2026-11-20T10:00:00Z")).toMatch(/noviembre de 2026/);
    expect(formatMemoryDateTime("2026-11-20T10:00:00Z")).toMatch(/\d{2}:\d{2}/);
  });
  it("sin fecha o inválida: null", () => {
    expect(formatMemoryDateTime(undefined)).toBeNull();
    expect(formatMemoryDateTime("x")).toBeNull();
  });
});
