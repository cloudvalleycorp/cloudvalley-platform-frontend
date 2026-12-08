import { describe, it, expect } from "vitest";
import { portfolioBarData } from "@/components/investor/portfolioBarData";

const req = { requirement_id: "r1", name: "MRR", value_type: "number" } as unknown as Parameters<typeof portfolioBarData>[1];

describe("portfolioBarData", () => {
  it("un faltante no dibuja barra: displayValue es null, nunca 0, y el rótulo dice 'Sin dato'", () => {
    const [row] = portfolioBarData([{ name: "Acme", value: null, status: "no_data" }], req);
    expect(row.displayValue).toBeNull();
    expect(row.label).toBe("Sin dato");
  });

  it("un valor 0 real sí dibuja su barra (cero con dato)", () => {
    const [row] = portfolioBarData([{ name: "Acme", value: 0, status: "reported" }], req);
    expect(row.displayValue).toBe(0);
    expect(row.label).not.toBe("Sin dato");
  });

  it("una celda oculta no tiene barra y se rotula 'No visible'", () => {
    const [row] = portfolioBarData([{ name: "Acme", value: 123, status: "hidden" }], req);
    expect(row).toMatchObject({ value: null, displayValue: null, label: "No visible" });
  });

  it("ordena de mayor a menor y deja los faltantes al final", () => {
    const rows = portfolioBarData(
      [
        { name: "A", value: null, status: "no_data" },
        { name: "B", value: 5, status: "reported" },
        { name: "C", value: 9, status: "reported" },
      ],
      req,
    );
    expect(rows.map((r) => r.name)).toEqual(["C", "B", "A"]);
  });
});
