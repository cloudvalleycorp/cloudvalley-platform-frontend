import { describe, expect, it } from "vitest";
import { buildPortfolioCsv, csvText } from "@/lib/portfolioCsv";
import type { PortfolioDashboardRow } from "@/lib/metricRequirements";

const P = "2026-11";
const row = (company_id: string, requirement_id: string, value: number | null, status = "ok"): PortfolioDashboardRow =>
  ({ company_id, company_name: "", origin: "requirement", requirement_id, metric_id: null, values: { [P]: value }, compliance_status: { [P]: status } }) as PortfolioDashboardRow;

describe("CSV del portfolio (AUD-427)", () => {
  it("un nombre que empieza con = + - @ no se ejecuta como fórmula", () => {
    for (const bad of ["=1+1", "+A1", "-A1", "@SUM(A1)"]) expect(csvText(bad)).toBe(`"'${bad}"`);
    expect(csvText("Acme")).toBe('"Acme"');
    expect(csvText('di "x"')).toBe('"di ""x"""');
  });

  it("empieza con BOM UTF-8 para que Excel lea los acentos", () => {
    expect(buildPortfolioCsv([], [], new Map(), P).startsWith("\uFEFF")).toBe(true);
  });

  it("distingue No aplica, No visible y Sin dato, y no toca los números negativos", () => {
    const mandatory = [{ requirement_id: "r1", name: "Caja", target_startup_ids: ["c1", "c2", "c3"] }, { requirement_id: "r2", name: "MRR", target_startup_ids: ["c1"] }];
    const rows = new Map([["c1|r1", row("c1", "r1", -5)], ["c2|r1", row("c2", "r1", null)], ["c3|r1", row("c3", "r1", 7, "hidden")]]);
    const csv = buildPortfolioCsv(
      [{ id: "c1", name: "=Acme" }, { id: "c2", name: "Beta" }, { id: "c3", name: "Gamma" }],
      mandatory, rows, P,
    );
    const lines = csv.slice(1).split("\n");
    expect(lines[1]).toBe(`"'=Acme","-5","Sin dato"`);
    expect(lines[2]).toBe(`"Beta","Sin dato","No aplica"`);
    expect(lines[3]).toBe(`"Gamma","No visible","No aplica"`);
  });
});
