import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ImportLogTable } from "@/components/financial/ImportLogTable";
import type { ImportLogEntry } from "@/lib/financialData";

const log = (triggered_by: string): ImportLogEntry => ({
  import_log_id: `l-${triggered_by}`, source_type: "manual_form", period: "2026-10", status: "success",
  rows_processed: 1, rows_rejected: 0, row_errors: [], triggered_by, started_at: "2026-10-30T15:00:00Z", finished_at: "2026-10-30T15:00:00Z",
});

describe("ImportLogTable: origen de cada carga", () => {
  it("muestra la etiqueta y no el valor crudo", () => {
    render(<ImportLogTable logs={[log("mcp"), log("admin_correction"), log("nuevo_origen")]} emptyLabel="vacío" />);
    expect(screen.getByText(/Carga desde una IA/)).toBeInTheDocument();
    expect(screen.getByText(/Corrección del equipo de CloudValley/)).toBeInTheDocument();
    expect(screen.getByText(/Otro origen/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/admin_correction|nuevo_origen|· mcp/);
  });
});
