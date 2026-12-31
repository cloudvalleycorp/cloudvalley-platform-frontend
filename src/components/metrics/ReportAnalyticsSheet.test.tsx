import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ReportAnalyticsSheet } from "./ReportAnalyticsSheet";

afterEach(() => vi.unstubAllGlobals());

describe("ReportAnalyticsSheet: nombres completos (FND-38)", () => {
  it("el nombre del fondo y de la persona pueden pasar a dos líneas, no se cortan con puntos", async () => {
    const fundName = "Cloud VC Inversiones Asociadas";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          total_opens: 3,
          total_active_seconds: 90,
          by_version: [],
          by_fund: [{ fund_id: "f1", opens: 2, active_seconds: 60, max_scroll_pct: 80 }],
          by_person: [{ viewer_user_id: "u1", viewer_name: "Una Persona Con Nombre Largo", opens: 1, active_seconds: 30, max_scroll_pct: 50 }],
        }),
      }),
    );
    render(
      <ReportAnalyticsSheet
        open
        onOpenChange={() => {}}
        companyId="c1"
        reportId="r1"
        connections={[{ counterpart_type: "fund", counterpart_id: "f1", counterpart_name: fundName } as never]}
      />,
    );
    const fund = await screen.findByText(fundName);
    const person = await screen.findByText("Una Persona Con Nombre Largo");
    expect(fund).not.toHaveClass("truncate");
    expect(person).not.toHaveClass("truncate");
    expect(fund).toHaveClass("break-words");
    // Las cifras van debajo del nombre y no le quitan ancho: la fila es una columna.
    expect(fund.nextElementSibling).not.toHaveClass("shrink-0");
    expect(fund.parentElement).toHaveClass("flex-col");
  });
});

describe("ReportAnalyticsSheet: cuerpo malformado", () => {
  it("una respuesta 200 sin by_fund ni by_person no deja la pantalla en blanco", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ total_opens: 1, total_active_seconds: 10, by_version: [{ version: 1, opens: 1, total_active_seconds: 10 }] }),
      }),
    );
    render(<ReportAnalyticsSheet open onOpenChange={() => {}} companyId="c1" reportId="r1" connections={[]} />);
    expect(await screen.findByText("Por versión publicada")).toBeInTheDocument();
    expect(screen.queryByText("Por fondo")).not.toBeInTheDocument();
  });
});
