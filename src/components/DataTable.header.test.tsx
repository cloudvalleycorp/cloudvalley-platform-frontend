import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { DataTable } from "@/components/DataTable";

describe("DataTable: headerClassName", () => {
  it("el encabezado usa el mismo padding horizontal que la celda cuando ésta lo cambia", () => {
    render(
      <DataTable
        columns={[{ header: "Cifra", align: "right", cellClassName: "px-3", headerClassName: "px-3", cell: (r: number) => <span>{r}</span> }]}
        rows={[1]}
        rowKey={(r) => String(r)}
        emptyLabel="Sin datos"
      />,
    );
    const th = screen.getByText("Cifra").closest("th")!;
    const td = screen.getByText("1").closest("td")!;
    expect(th.className).toContain("px-3");
    expect(th.className).not.toContain("px-5");
    expect(td.className).toContain("px-3");
  });
});
